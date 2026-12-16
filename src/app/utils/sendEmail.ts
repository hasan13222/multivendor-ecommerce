import nodemailer from "nodemailer";
import config from "../config";

export const sendEmail = async (email: string, resetLink: string) => {
  if (!config.smtp_user || !config.smtp_password) {
    throw new Error("Email is not configured: set SMTP_USER and SMTP_PASSWORD");
  }
  // Port 587 uses STARTTLS: `secure` must be false and TLS is upgraded after connecting.
  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 587,
    secure: false,
    requireTLS: true,
    auth: {
      user: config.smtp_user,
      pass: config.smtp_password,
    },
  });

  await transporter.sendMail({
    from: config.smtp_user,
    to: email,
    subject: "Reset your password",
    text: `Open this link within 30 minutes to reset your password: ${resetLink}`,
    html: `<p>Open <a href="${resetLink}">this link</a> within 30 minutes to reset your password.</p><p>If you didn't ask for this, you can ignore this email.</p>`,
  });
};
