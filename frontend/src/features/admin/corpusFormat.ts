export function formatNumber(value: number) {
  return value.toLocaleString('en-US')
}

export function formatBytes(value: number) {
  const units = ['bytes', 'KB', 'MB', 'GB', 'TB']
  let amount = value
  let unit = 0
  while (amount >= 1000 && unit < units.length - 1) {
    amount /= 1000
    unit += 1
  }
  return unit === 0 ? `${value} bytes` : `${amount.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${units[unit]}`
}
