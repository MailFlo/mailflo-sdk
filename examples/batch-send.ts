import { MailFlo } from '@mailflodev/sdk';

const mailflo = new MailFlo(process.env.MAILFLO_API_KEY!);

async function main() {
  const { data, error } = await mailflo.batch.send([
    {
      from: 'hello@yourdomain.com',
      to: 'alice@example.com',
      subject: 'Hello Alice',
      html: '<p>Welcome, Alice!</p>',
    },
    {
      from: 'hello@yourdomain.com',
      to: 'bob@example.com',
      subject: 'Hello Bob',
      html: '<p>Welcome, Bob!</p>',
    },
  ]);

  if (error) {
    console.error('Batch send failed:', error.message);
    return;
  }

  console.log(`Sent ${data.data.length} emails:`);
  for (const email of data.data) {
    console.log(`  ID: ${email.id}`);
  }
}

main().catch(console.error);
