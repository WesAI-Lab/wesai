export interface LegalSection {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalDocument {
  title: string;
  description: string;
  lastUpdated: string;
  sections: LegalSection[];
}

const lastUpdated = 'December 26, 2026';

export const LEGAL_COPY: Record<'privacy' | 'terms', LegalDocument> = {
  privacy: {
    title: 'Privacy Policy',
    description: 'How WesAI collects, uses, stores, and protects information when you use the WesAI workspace.',
    lastUpdated,
    sections: [
      {
        heading: 'Information we handle',
        paragraphs: [
          'When you use WesAI, we may handle information you provide directly, including your Google account identity, chat messages, uploaded attachments, generated artifacts, saved memories, custom instructions, and account preferences.',
          'We also receive technical information needed to operate the service, such as browser requests, connection status, error details, and basic service diagnostics.',
        ],
      },
      {
        heading: 'How we use information',
        bullets: [
          'Authenticate you and keep your workspace associated with your account.',
          'Process chat, image, search, memory, and Live audio requests that you initiate.',
          'Store and restore the conversations, artifacts, settings, and memories you choose to save.',
          'Protect the service, investigate failures, and improve reliability and performance.',
        ],
      },
      {
        heading: 'AI providers and data processing',
        paragraphs: [
          'WesAI sends the content required to fulfill your request to Google Gemini through a server-side integration. Your Gemini API key is kept on the server and is not sent to your browser.',
          'Review Google\'s applicable terms and privacy documentation for information about Google services used to process requests. Do not submit sensitive information unless you are comfortable with the processing required to provide the requested feature.',
        ],
      },
      {
        heading: 'Storage and deletion',
        paragraphs: [
          'WesAI uses Firebase Authentication and Cloud Firestore for account and workspace data. Some workspace state may also be cached locally in your browser for faster loading.',
          'You can export or delete conversations from the Data section of Settings. Account-level deletion requests and questions about retained data should be directed to the WesAI service owner before launch with the appropriate support contact added here.',
        ],
      },
      {
        heading: 'Security',
        paragraphs: [
          'We use authentication, server-side secret handling, same-origin checks for the Live connection, and Firestore security rules as part of the service security design. No online service can guarantee absolute security, so protect your account and avoid sharing credentials or highly sensitive content.',
        ],
      },
      {
        heading: 'Policy updates and contact',
        paragraphs: [
          'We may update this policy as WesAI changes. The effective date at the top of this page identifies the current version.',
          'Add the final privacy contact email and any jurisdiction-specific disclosures here before publishing this policy for users.',
        ],
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    description: 'The rules for accessing and using the WesAI workspace.',
    lastUpdated,
    sections: [
      {
        heading: 'Using WesAI',
        paragraphs: [
          'WesAI provides an AI workspace for conversation, research, content generation, artifact previews, and related productivity features. You may use the service only when you can legally agree to these terms.',
          'You are responsible for the activity that occurs through your account and for keeping your sign-in access secure.',
        ],
      },
      {
        heading: 'AI-generated content',
        paragraphs: [
          'AI responses can be incomplete, inaccurate, or inappropriate for a particular purpose. Review generated content before relying on it, publishing it, or using it for decisions that affect people, money, safety, health, or legal rights.',
          'WesAI does not guarantee that generated content is unique, correct, available, or suitable for your intended use.',
        ],
      },
      {
        heading: 'Your content',
        paragraphs: [
          'You retain responsibility for the content you submit and the content you create or export through WesAI. You must have the rights and permissions needed to submit files, text, images, audio, or other material to the service.',
        ],
      },
      {
        heading: 'Prohibited use',
        bullets: [
          'Do not use WesAI to violate applicable law, another person\'s rights, or the terms of connected services.',
          'Do not attempt to bypass authentication, abuse service limits, interfere with the service, or access another user\'s data.',
          'Do not use generated output as a substitute for qualified professional advice where professional review is required.',
        ],
      },
      {
        heading: 'Availability and changes',
        paragraphs: [
          'Features, models, limits, and availability may change as the service evolves. We may suspend access when necessary to protect users, the service, or connected providers.',
          'The service is provided on an as-available basis. To the extent permitted by law, WesAI is not responsible for indirect losses arising from reliance on generated content or service interruptions.',
        ],
      },
      {
        heading: 'Updates and contact',
        paragraphs: [
          'We may update these terms as WesAI changes. Continued use after an update means you accept the revised terms where permitted by law.',
          'Add the final legal entity name, governing law, dispute terms, and service contact before publishing these terms for users.',
        ],
      },
    ],
  },
};
