// Which status can move to which (developer-controlled rules)
export const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  PENDING:   ["CANCELLED"],
  PAID:      ["SHIPPED", "CANCELLED"],
  SHIPPED:   ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
  REFUNDED:  []
};

// Order statuses where a captured payment can be refunded
export const REFUNDABLE_STATUSES = ["PAID", "SHIPPED", "DELIVERED", "CANCELLED"];

export function canMove(fromStatus: string, toStatus: string) {
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  if (allowed === undefined) {
    return false;
  }
  for (let i = 0; i < allowed.length; i++) {
    if (allowed[i] === toStatus) {
      return true;
    }
  }
  return false;
}