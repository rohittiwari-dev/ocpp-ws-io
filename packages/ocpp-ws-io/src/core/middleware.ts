/**
 * Middleware handling for intercepting and modifying OCPP operations.
 *
 * Implements an onion-model middleware stack (similar to Koa/Axios)
 * allowing cross-cutting concerns like logging, authentication, and validation.
 */

export type MiddlewareNext<TReturn = unknown> = () => Promise<TReturn>;

export type MiddlewareFunction<TContext, TReturn = unknown> = (
  context: TContext,
  next: MiddlewareNext<TReturn>,
) => Promise<TReturn> | TReturn;

/**
 * A middleware as the stack runs it: `execute()` hands each one a `next`
 * for its own TReturn, whichever TReturn the middleware was added with.
 */
type StackedMiddleware<TContext> = <TReturn>(
  context: TContext,
  next: MiddlewareNext<TReturn>,
) => Promise<TReturn> | TReturn;

/**
 * The rest of the chain as a middleware sees it: `promise`, reporting when the
 * middleware reads its outcome. A plain object, not a Promise, because
 * `await` on a native promise reads it without calling `then`.
 */
function watched<T>(promise: Promise<T>, onRead: () => void): Promise<T> {
  return {
    // biome-ignore lint/suspicious/noThenProperty: a thenable is the point
    then(onfulfilled, onrejected) {
      onRead();
      return promise.then(onfulfilled, onrejected);
    },
    catch(onrejected) {
      onRead();
      return promise.catch(onrejected);
    },
    finally(onfinally) {
      onRead();
      return promise.finally(onfinally);
    },
    [Symbol.toStringTag]: "Promise",
  };
}

export class MiddlewareStack<TContext> {
  private _stack: StackedMiddleware<TContext>[] = [];

  /**
   * Add a middleware function to the stack.
   */
  use<TReturn = unknown>(
    middleware: MiddlewareFunction<TContext, TReturn>,
  ): void {
    this._stack.push(middleware as StackedMiddleware<TContext>);
  }

  /**
   * Execute the middleware stack composed with a runner function.
   *
   * @param context The context object to pass through middleware
   * @param runner The final function to execute (the "core" logic)
   */
  async execute<TReturn = unknown>(
    context: TContext,
    runner: (context: TContext) => Promise<TReturn> | TReturn,
  ): Promise<TReturn> {
    let index = -1;

    const dispatch = async (i: number): Promise<TReturn> => {
      if (i <= index) {
        throw new Error("next() called multiple times");
      }
      index = i;

      const fn = this._stack[i];

      if (i === this._stack.length) {
        return runner(context);
      }

      if (!fn) {
        return undefined as unknown as TReturn;
      }

      // A middleware that calls next() without awaiting or returning it
      // still has the rest of the chain awaited here: the call settles with
      // its real outcome, and a failure further down is raised instead of
      // escaping as an unhandled rejection. One that read the outcome (await,
      // then, catch) has handled it, and what it returns stands: a catch that
      // recovers was overruled by this await (report H3).
      let downstream: Promise<TReturn> | undefined;
      let read = false;
      const result = await fn(context, () => {
        downstream = dispatch(i + 1);
        // Handled from the start, in case it fails while the middleware is
        // still running; the await below still raises the error.
        downstream.catch(() => {});
        return watched(downstream, () => {
          read = true;
        });
      });
      if (!downstream) return result;
      // A middleware that returns nothing passes on the outcome of the rest of
      // the chain, its error included, so `await next();` with no `return`
      // keeps a call's result and `next().then(log)` still raises. Only a
      // middleware that returns a value can answer instead.
      if (result === undefined) return await downstream;
      if (!read) await downstream;
      return result;
    };

    return dispatch(0);
  }
}
