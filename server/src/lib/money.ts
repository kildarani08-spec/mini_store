// Work in paise (whole numbers) to avoid decimal errors
export function toPaise(price: string) {
  return Math.round(Number(price) * 100);
}

export function toRupees(paise: number) {
  return (paise / 100).toFixed(2);
}