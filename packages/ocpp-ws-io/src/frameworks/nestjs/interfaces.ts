import type { IncomingMessage } from "node:http";
import type { FactoryProvider, ModuleMetadata, Type } from "@nestjs/common";
import type { OCPPServerClient } from "../../server/server-client.js";
import type { RouterConfig, ServerOptions } from "../../types/server.js";

export interface OcppGatewayOptions extends RouterConfig {
  path?: string | undefined;
}

export interface OcppNestOptions {
  /**
   * Automatically attach the OCPP upgrade handler to Nest's HTTP server.
   * Defaults to true.
   */
  autoAttach?: boolean | undefined;
  /**
   * Only pass matching upgrade requests to OCPP. This is useful when the same
   * Nest app also owns Socket.IO or other WebSocket gateways.
   */
  upgradePathPrefix?: string | string[] | undefined;
  /**
   * Advanced upgrade filter. Return true to let OCPP handle the request.
   */
  upgradeFilter?:
    | ((pathname: string, req: IncomingMessage) => boolean)
    | undefined;
}

export type OcppModuleOptions = ServerOptions & OcppNestOptions;

export interface OcppOptionsFactory {
  createOcppOptions(): Promise<OcppModuleOptions> | OcppModuleOptions;
}

/** `OcppModule.forRootAsync()`'s options, with Nest's own module and injection types. */
export interface OcppModuleAsyncOptions {
  imports?: ModuleMetadata["imports"] | undefined;
  /** Providers to hand `useFactory`, in its parameters' order. */
  inject?: FactoryProvider["inject"] | undefined;
  /** Takes the providers named in `inject`, whatever their types. */
  useFactory?:
    | ((...args: never[]) => Promise<OcppModuleOptions> | OcppModuleOptions)
    | undefined;
  useClass?: Type<OcppOptionsFactory> | undefined;
  useExisting?: Type<OcppOptionsFactory> | undefined;
}

export interface OnOcppClientConnected {
  onOcppClientConnected(client: OCPPServerClient): void | Promise<void>;
}

export interface OnOcppClientDisconnected {
  onOcppClientDisconnected(
    client: OCPPServerClient,
    code: number,
    reason: string,
  ): void | Promise<void>;
}

export interface OnOcppClientError {
  onOcppClientError(
    client: OCPPServerClient,
    error: Error,
  ): void | Promise<void>;
}

export enum OcppParamType {
  CLIENT = 0,
  MESSAGE = 1,
  PARAMS = 2,
  CONTEXT = 3,
  IDENTITY = 4,
  PATH = 5,
  SESSION = 6,
  PATH_PARAMS = 7,
  PROTOCOL = 8,
  MESSAGE_ID = 9,
  HANDSHAKE = 10,
}

export interface OcppParamMetadata {
  type: OcppParamType;
  data?: string | undefined;
}
