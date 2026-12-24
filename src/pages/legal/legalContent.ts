/**
 * Text of the public legal pages (/privacy, /terms). Kept as data so the
 * pages stay plain, fast and easy to update: bump LEGAL_VERSION and
 * LEGAL_LAST_UPDATED whenever either document changes in substance.
 */

import { LEGAL_LAST_UPDATED, LEGAL_VERSION } from "@/domain/legalVersion";

export { LEGAL_LAST_UPDATED, LEGAL_VERSION };

export const LEGAL_CONTACT = {
  name: "Prince",
  email: "prince.work.1721@gmail.com",
} as const;

export type LegalBlock =
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] };

export interface LegalSection {
  heading: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  title: string;
  /** One-paragraph plain-language summary shown above the sections. */
  summary: string;
  sections: LegalSection[];
}

const CONTACT_LINE = `${LEGAL_CONTACT.name}, ${LEGAL_CONTACT.email}`;

export const PRIVACY_POLICY: LegalDoc = {
  title: "Privacy Policy",
  summary:
    "Splitr keeps only what it needs to split expenses with the people you choose. No passwords, no bank details, no ads, no tracking. You can download or delete your data at any time from Account → Privacy & Data.",
  sections: [
    {
      heading: "Who we are",
      blocks: [
        {
          type: "p",
          text: `Splitr is run by ${LEGAL_CONTACT.name}, an individual based in India ("we", "us"). We decide how your personal data is used for the purposes in this policy. You can reach us at ${LEGAL_CONTACT.email}.`,
        },
      ],
    },
    {
      heading: "What we collect",
      blocks: [
        {
          type: "ul",
          items: [
            "Account details: your name and email address, and, if you choose to add them, your UPI ID and a recovery email address.",
            "Ledger data: the groups you create or join, their members, expenses, amounts, categories, notes, payments you record, reminders and recurring expenses.",
            "Security data: the public keys of your trusted devices, your passkeys' public keys and labels, device names, and recovery codes stored only as one-way hashes. Your private keys and passkey secrets never leave your device.",
            "Push notification details, only if you turn on reminders: the address your browser's push service gives us to deliver notifications.",
            "Technical logs: request times, error details and a one-way hash of your IP address, used to keep the service secure, limit abuse and fix problems.",
            "Abuse protection: to limit repeated requests and sign-in attempts, your IP address or email address is counted for a short time (at most 24 hours), then discarded.",
            "Error reports: if the app or server hits an unexpected error, a report with the error message, where in the code it happened, your browser and app version, and the page address without its query string. Email addresses and secrets are removed before the report leaves your device or our server. Sentry may note the approximate city and country your connection comes from; your IP address itself is not stored.",
          ],
        },
        {
          type: "p",
          text: "We do not collect passwords, bank or card details, your contact list or your precise location, and we do not use advertising or analytics trackers.",
        },
      ],
    },
    {
      heading: "How we use it",
      blocks: [
        {
          type: "ul",
          items: [
            "To run Splitr: keep your groups and balances, sync them across your devices and show them to the members of each group.",
            "To send the reminders and notifications you or your group members trigger.",
            "To keep accounts secure: verify devices, prevent abuse and investigate problems.",
          ],
        },
        {
          type: "p",
          text: "We do not sell your data or use it for advertising. We process it because you asked us to provide Splitr (your consent when you sign up), and you can withdraw that consent at any time by deleting your account.",
        },
      ],
    },
    {
      heading: "Who can see it",
      blocks: [
        {
          type: "ul",
          items: [
            "Members of a group you belong to can see your name, your UPI ID (if added) and the expenses and payments in that group.",
            "People who add you as a friend use your email address to find your account. We never show your email address to other members.",
            "Our service providers store and process data for us: Vercel (the web app), Render (the API), MongoDB Atlas (the database), Upstash (short-lived counters and sign-in state that protect the service), GitHub (encrypted database backups) and Sentry (error reports). Their servers may be outside India.",
            "Your email address is used to send you one-time codes and security notices, for example when a device signs in to your account. They are sent through Google's Gmail service from our support address, so Google handles those messages.",
            "If you add a recovery email, we use it only to send codes and security notices about your account, in the same way. Those messages show your main email address partly hidden, and nobody else can see your recovery email. Only add an address whose owner agrees to this.",
            "If you turn on push notifications, your browser's push service (for example Google, Mozilla, Apple or Microsoft) delivers them.",
            "We may disclose data when the law requires it, or to protect the safety of our users.",
          ],
        },
      ],
    },
    {
      heading: "Cookies and storage on your device",
      blocks: [
        {
          type: "p",
          text: "Splitr does not use cookies. It uses your browser's own storage (local storage, session storage and IndexedDB) only for things the app needs to work:",
        },
        {
          type: "ul",
          items: [
            "your device's signing key, which proves requests come from your trusted device;",
            "an offline copy of your groups and any changes waiting to sync;",
            "your sign-in state on this device and your theme choice.",
          ],
        },
        {
          type: "p",
          text: "None of this is used to track you, so we do not ask for cookie consent. Signing out or clearing this site's data removes it, but this device will then need to be verified again.",
        },
      ],
    },
    {
      heading: "How long we keep it",
      blocks: [
        {
          type: "p",
          text: "We keep your data while your account is active. Reminders are deleted automatically after 30 days, and technical logs are kept only for a short period.",
        },
        {
          type: "p",
          text: 'When you delete your account, we immediately remove your name, email address, recovery email, UPI ID, device keys, passkeys, recovery codes and push subscriptions. Expenses and payments you shared stay in those groups and show as "Deleted user", because the other members\' balances depend on them. Copies may remain in our providers\' backups for a limited time before they are overwritten.',
        },
      ],
    },
    {
      heading: "Your rights",
      blocks: [
        {
          type: "ul",
          items: [
            "Access: download a copy of your data from Account → Privacy & Data → Download my data.",
            "Correction: edit your name and UPI ID in the app, or ask us to fix anything else.",
            "Deletion: delete your account from Account → Privacy & Data. We confirm it's you with a code sent to your email or recovery email; if you can't read either inbox, email us.",
            "Withdraw consent: turn off push notifications, or delete your account.",
            "Nomination: name someone who may exercise these rights for you if you die or cannot act, by emailing us.",
          ],
        },
        {
          type: "p",
          text: `For any question or complaint about your data, contact our grievance contact: ${CONTACT_LINE}. We will reply within 30 days. If you are not satisfied with our answer, you can complain to the Data Protection Board of India.`,
        },
      ],
    },
    {
      heading: "Security",
      blocks: [
        {
          type: "p",
          text: "Data is encrypted in transit (HTTPS). Changes to your account are signed by your trusted devices, sign-in uses passkeys, approval on another device, backup codes or codes sent to your email instead of passwords, and recovery codes are stored only as hashes. No system is perfectly secure; if a breach affects your data, we will tell you and the authorities as the law requires.",
        },
      ],
    },
    {
      heading: "Children",
      blocks: [
        {
          type: "p",
          text: "Splitr is meant for people aged 18 or over. If you believe a child has created an account, contact us and we will delete it.",
        },
      ],
    },
    {
      heading: "Changes to this policy",
      blocks: [
        {
          type: "p",
          text: "We will update the date at the top when this policy changes, and tell you in the app before any significant change takes effect.",
        },
      ],
    },
  ],
};

export const TERMS_OF_SERVICE: LegalDoc = {
  title: "Terms of Service",
  summary:
    "Splitr is a free tool for recording shared expenses and working out who owes whom. It never holds or moves money. Use it honestly, keep your devices and recovery codes safe, and double-check amounts before you pay.",
  sections: [
    {
      heading: "Agreeing to these terms",
      blocks: [
        {
          type: "p",
          text: `These terms are an agreement between you and ${LEGAL_CONTACT.name}, who runs Splitr. By creating an account or using Splitr you agree to them and to our Privacy Policy. You must be 18 or over to use Splitr.`,
        },
      ],
    },
    {
      heading: "What Splitr is, and is not",
      blocks: [
        {
          type: "p",
          text: "Splitr helps you record shared expenses, see balances and settle up. It is not a bank, wallet, payment service or lender, and it never holds, sends or receives money.",
        },
        {
          type: "p",
          text: "Pay and UPI buttons only open your own payment app. Any payment is between you, the other person and your bank or UPI provider. Recording a payment in Splitr does not prove that money actually moved.",
        },
      ],
    },
    {
      heading: "Your account",
      blocks: [
        {
          type: "ul",
          items: [
            "Your account is tied to your trusted devices, passkeys, recovery codes and recovery email. Keep them safe: if you set some up and lose all of them, we may not be able to restore your access. If you set none up, a code sent to your email is enough to sign in, so anyone who can read your inbox could get in.",
            "You are responsible for what is done from your devices.",
            "Give accurate details, and only add people to groups or as friends if they would expect it.",
          ],
        },
      ],
    },
    {
      heading: "Your content",
      blocks: [
        {
          type: "p",
          text: "You own the data you put into Splitr. You allow us to store, process and show it to the members of your groups, only as needed to run the service. Other members can see and act on what you share in a group.",
        },
      ],
    },
    {
      heading: "Acceptable use",
      blocks: [
        {
          type: "p",
          text: "Do not use Splitr to:",
        },
        {
          type: "ul",
          items: [
            "break the law, commit fraud or record fake debts;",
            "harass anyone, including by sending excessive reminders;",
            "impersonate someone else;",
            "attack, overload, scrape or try to get around the security of the service.",
          ],
        },
      ],
    },
    {
      heading: "A free service",
      blocks: [
        {
          type: "p",
          text: "Splitr is currently free. It runs on free hosting, so it may sometimes be slow or unavailable. We may change, pause or end features, or the service itself; if we plan to shut down, we will give notice so you can download your data. Keep your own export of anything important.",
        },
      ],
    },
    {
      heading: "No warranty",
      blocks: [
        {
          type: "p",
          text: 'Splitr is provided "as is". Balances are calculated from what group members enter, so check amounts before you pay anyone. Nothing in Splitr is financial, legal or tax advice.',
        },
      ],
    },
    {
      heading: "Limitation of liability",
      blocks: [
        {
          type: "p",
          text: "To the fullest extent the law allows, we are not liable for indirect or consequential losses, for money paid or not paid between users, for mistakes in amounts entered by users, or for loss of data. Nothing in these terms limits any liability that cannot be limited under Indian law.",
        },
      ],
    },
    {
      heading: "Ending your use",
      blocks: [
        {
          type: "p",
          text: "You can delete your account at any time from Account → Privacy & Data. We may suspend or close accounts that break these terms or put other users at risk.",
        },
      ],
    },
    {
      heading: "Changes to these terms",
      blocks: [
        {
          type: "p",
          text: "We will update the date at the top when these terms change, and tell you in the app before any significant change takes effect. If you keep using Splitr after that, the new terms apply.",
        },
      ],
    },
    {
      heading: "Law and contact",
      blocks: [
        {
          type: "p",
          text: `These terms are governed by the laws of India, and disputes are subject to the courts of India. Questions? Contact ${CONTACT_LINE}.`,
        },
      ],
    },
  ],
};
