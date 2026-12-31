// The emails a shared server sends: a sign-in code, or that there is no place.
import { fetch } from 'undici';

import { config } from '#load-config';

const TIMEOUT_MS = 10 * 1000;

type Mail = { to: string; subject: string; text: string };

export async function sendMail({ to, subject, text }: Mail): Promise<boolean> {
  try {
    const response = await fetch(config.get('shared.mailUrl'), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.get('shared.mailKey')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.get('shared.mailFrom'),
        to: [to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The answer can repeat the address, so only its number is written down
    if (!response.ok) console.log(`Email not accepted: ${response.status}`);
    await response.body?.cancel();
    return response.ok;
  } catch {
    console.log('Email service did not answer');
    return false;
  }
}

export function codeMail(to: string, code: string, minutes: number): Mail {
  return {
    to,
    subject: `${code} is your GuapWise code`,
    text: [
      `Your code: ${code}`,
      '',
      `Type it in GuapWise. It works for ${minutes} minutes, only on the device that asked for it.`,
      '',
      'Never give it to anyone. GuapWise will not ask you for it.',
      'You did not ask for a code? Then you can leave this email alone.',
    ].join('\n'),
  };
}

export function noPlaceMail(to: string): Mail {
  return {
    to,
    subject: 'No place for a GuapWise account yet',
    text: [
      'You asked for a GuapWise account, but all places are taken for now.',
      '',
      'GuapWise works without one too: your budget then stays on the one device you use it on.',
      '',
      'You can write to hello@guapwise.eu to hear when there is a place.',
    ].join('\n'),
  };
}
