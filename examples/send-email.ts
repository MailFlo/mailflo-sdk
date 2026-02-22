import { MailFlo } from '@mailflodev/sdk';

// String constructor (Resend-compatible)
const mailflo = new MailFlo(process.env.MAILFLO_API_KEY!);

// Or: new MailFlo({ apiKey: process.env.MAILFLO_API_KEY! })

async function main() {
  // Send an email
  const { data, error } = await mailflo.emails.send({
    from: 'hello@yourdomain.com',
    to: 'recipient@example.com',
    subject: 'Test from MailFlo SDK',
    html: '<h1>Hello!</h1><p>This is a test email sent via the MailFlo SDK.</p>',
    text: 'Hello! This is a test email sent via the MailFlo SDK.',
  });

  if (error) {
    console.error('Failed to send:', error.message);
    return;
  }

  console.log('Email sent:', data.id);

  // Get email status
  const { data: email, error: getError } = await mailflo.emails.get(data.id);
  if (getError) {
    console.error('Failed to get email:', getError.message);
    return;
  }
  console.log('Status:', email.status);

  // List recent emails
  const { data: list, error: listError } = await mailflo.emails.list({ page: 1, pageSize: 10 });
  if (listError) {
    console.error('Failed to list:', listError.message);
    return;
  }
  console.log(`Showing ${list.data.length} of ${list.pagination.total} emails`);
  for (const e of list.data) {
    console.log(`  ${e.id} → ${e.toEmail} [${e.status}]`);
  }
}

main().catch(console.error);
