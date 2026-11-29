/** PayNow plan orders ship dark: on only when the env value is exactly "true". */
export function planOrdersEnabled(): boolean {
  return process.env.PLAN_ORDERS_ENABLED === "true";
}
