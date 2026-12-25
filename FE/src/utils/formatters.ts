export function formatCurrency(price: number, currency = 'VND'): string {
  try {
    return new Intl.NumberFormat('vi-VN', {
      style: 'currency',
      currency: currency.toUpperCase(),
      maximumFractionDigits: currency.toUpperCase() === 'VND' ? 0 : 2,
    }).format(price);
  } catch {
    return `${price.toLocaleString('vi-VN')} ${currency}`;
  }
}
