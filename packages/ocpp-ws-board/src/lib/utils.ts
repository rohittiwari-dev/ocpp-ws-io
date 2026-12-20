import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Shows a lowercase enum value such as "online" as "Online". */
export function sentenceCase(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** "1 charger", "3 chargers". */
export function plural(count: number, noun: string, pluralNoun = `${noun}s`) {
  return `${count.toLocaleString()} ${count === 1 ? noun : pluralNoun}`;
}
