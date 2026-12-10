import nodemailer from "nodemailer";

let transporter: any = null;

async function getTransporter() {
  if (transporter !== null) {
    return transporter;
  }

  if (process.env.SMTP_HOST) {
    // Real email provider (later: Resend, AWS SES...)
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT),
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  } else {
    // Free fake inbox for testing (Ethereal) - nothing is really delivered
    const testAccount = await nodemailer.createTestAccount();
    transporter = nodemailer.createTransport({
      host: "smtp.ethereal.email",
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass
      }
    });
    console.log("Using Ethereal test inbox: " + testAccount.user);
  }

  return transporter;
}

export async function sendEmail(to: string, subject: string, text: string) {
  const mailTransporter = await getTransporter();

  const info = await mailTransporter.sendMail({
    from: '"Mini Store" <no-reply@ministore.test>',
    to: to,
    subject: subject,
    text: text
  });

  const previewUrl = nodemailer.getTestMessageUrl(info);
  if (previewUrl) {
    console.log("Preview email: " + previewUrl);
  }
}