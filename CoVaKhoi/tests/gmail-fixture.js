import nodemailer from 'nodemailer';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';

// Loaded only by the isolated API test process.
nodemailer.createTransport = () => ({
  sendMail: message => appendFile(join(process.env.DATA_DIR, 'mail.jsonl'), JSON.stringify(message) + '\n'),
});
