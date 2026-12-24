// Hosted storage bills every request, so idle runners check in less often there.
export function timing(hosted = !!process.env.VERCEL) {
  return hosted
    ? { idleWait: 60000, renew: 300000, offlineAfter: 420000 }
    : { idleWait: 20000, renew: 30000, offlineAfter: 75000 };
}
