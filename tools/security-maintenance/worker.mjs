import { EmailMessage } from 'cloudflare:email';
import { maintain } from './monitor.mjs';

const sender = 'security@mapkai.com';

export default {
  async scheduled(_controller, env) {
    const summary = await maintain(env, Date.now(), async body => {
      // The single verified recipient comes from the restricted binding.
      const raw = [
        'From: MapKAI Security <' + sender + '>',
        'To: undisclosed-recipients:;',
        'Date: ' + new Date().toUTCString(),
        'Message-ID: <' + crypto.randomUUID() + '@mapkai.com>',
        'Subject: MapKAI usage and security alert',
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        '', body, '',
      ].join('\r\n');
      await env.OWNER_ALERT.send(new EmailMessage(sender, '', raw));
    });
    console.log({ event: 'mapkai_maintenance', ...summary });
  },
};
