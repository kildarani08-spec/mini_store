import { redisIncrWithTTL, redisGetNumber, redisTTL, redisDelete } from "../lib/redis";
import { addEmailJob } from "../lib/queue";

const MAX_EMAIL_FAILS = 5;
const MAX_IP_FAILS = 20;
const WINDOW_SECONDS = 15 * 60; // 15 minutes

function emailKey(email: string) {
  return "login_fail:email:" + email;
}

function ipKey(ip: string) {
  return "login_fail:ip:" + ip;
}

export async function checkLock(email: string, ip: string) {
  const emailCount = await redisGetNumber(emailKey(email));
  if (emailCount >= MAX_EMAIL_FAILS) {
    const secondsLeft = await redisTTL(emailKey(email));
    return { locked: true, retryAfter: secondsLeft };
  }

  const ipCount = await redisGetNumber(ipKey(ip));
  if (ipCount >= MAX_IP_FAILS) {
    const secondsLeft = await redisTTL(ipKey(ip));
    return { locked: true, retryAfter: secondsLeft };
  }

  return { locked: false, retryAfter: 0 };
}

export async function recordFailure(email: string, ip: string, userExists: boolean) {
  const emailCount = await redisIncrWithTTL(emailKey(email), WINDOW_SECONDS);
  const ipCount = await redisIncrWithTTL(ipKey(ip), WINDOW_SECONDS);

  if (emailCount === MAX_EMAIL_FAILS) {
    console.warn("ALERT: account locked after " + MAX_EMAIL_FAILS + " failed logins: " + email);

    if (userExists === true) {
      await addEmailJob("account_locked", { email: email });
    }
  }

  if (ipCount === MAX_IP_FAILS) {
    console.warn("ALERT: IP blocked after " + MAX_IP_FAILS + " failed logins: " + ip);
  }
}

export async function clearFailures(email: string) {
  await redisDelete(emailKey(email));
}