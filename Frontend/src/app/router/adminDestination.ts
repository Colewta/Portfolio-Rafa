export function adminDestination(from: unknown) {
  if (typeof from !== 'string' || !/^\/admin(?:[/?#]|$)/i.test(from) || /[\\\s\p{Cc}]/u.test(from)) {
    return '/admin'
  }

  const target = new URL(from, 'https://portfolio.invalid')
  const path = target.pathname
  if (!/^\/admin(?:\/|$)/i.test(path) || /^\/admin\/login\/*$/i.test(path)) return '/admin'

  try {
    const decoded = decodeURIComponent(path)
    if (/[\\\p{Cc}]/u.test(decoded) || /^\/admin\/login\/*$/i.test(decoded)) return '/admin'
  } catch {
    return '/admin'
  }

  return target.pathname + target.search + target.hash
}
