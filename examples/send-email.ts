import { MailFlo } from '@mailflodev/sdk';

const mailflo = new MailFlo({
  apiKey: process.env.MAILFLO_API_KEY!,
  // baseUrl: 'http://localhost:3000', // for local testing
  baseUrl: 'https://console-mailflo-dev.vercel.app',
});

async function main() {
  // Send an email
  const { id } = await mailflo.emails.send({
    from: 'hello@yourdomain.com',
    to: 'recipient@example.com',
    subject: 'Test from MailFlo SDK',
    html: '<h1>Hello!</h1><p>This is a test email sent via the MailFlo SDK.</p>',
    text: 'Hello! This is a test email sent via the MailFlo SDK.',
  });

  console.log('Email sent:', id);

  // Get email status
  const email = await mailflo.emails.get(id);
  console.log('Status:', email.status);

  // List recent emails
  const { data, pagination } = await mailflo.emails.list({ page: 1, pageSize: 10 });
  console.log(`Showing ${data.length} of ${pagination.total} emails`);
  for (const e of data) {
    console.log(`  ${e.id} → ${e.toEmail} [${e.status}]`);
  }
}

main().catch(console.error);
