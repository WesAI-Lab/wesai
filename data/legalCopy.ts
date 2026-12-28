export interface LegalSection {
  id?: string;
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
}

export interface LegalDocument {
  id: 'privacy' | 'terms';
  title: string;
  description: string;
  lastUpdated: string;
  sections: LegalSection[];
}

const lastUpdated = 'December 27, 2026';
const contactEmail = 'nocapjustcarry@gmail.com';

export const LEGAL_COPY: Record<'privacy' | 'terms', LegalDocument> = {
  privacy: {
    id: 'privacy',
    title: 'WesAI Privacy Policy',
    description: 'How WesAI collects, protects, processes, and manages your Google Sign-In profile, conversation threads, uploaded files, and personal intelligence.',
    lastUpdated,
    sections: [
      {
        id: 'scope',
        heading: '1. Scope & Introduction',
        paragraphs: [
          'This Privacy Policy explains how WesAI ("we", "our", or "the Service"), operated by Wesley Quintero at https://wesai.onrender.com/, handles information collected when you visit our public pages or sign in to use the WesAI workspace.',
          'By signing in with your Google Account and using WesAI, you acknowledge the collection and handling of your information as outlined in this policy. You may review this policy at any time at https://wesai.onrender.com/privacy without signing in.',
        ],
      },
      {
        id: 'information-collected',
        heading: '2. Information We Handle',
        paragraphs: [
          'WesAI is designed as a private, single-workspace productivity and AI research application. We collect only the minimum information required to operate your workspace:',
        ],
        bullets: [
          'Google Sign-In & Account Identity: When you choose to authenticate with Google via Firebase Authentication, WesAI receives only basic identity scopes (your Firebase Auth UID, verified email address, display name, and optional profile avatar URL). WesAI does not access your Gmail messages, Google Drive files, Calendar events, or Contacts.',
          'Conversations & Message Content: Text messages, conversation titles, app modes, and generated replies stored within your private workspace.',
          'Uploaded Attachments: Multimodal documents, source code, spreadsheets, presentations, and images uploaded for analysis or document parsing.',
          'Personal Intelligence (Neural Imprinting): Custom system instructions, saved memory items (facts, workflows, preferences), and generated About You summaries that you choose to store.',
          'Generated Interactive Artifacts: Single-file HTML tools, components, and code created during your sessions.',
          'Technical Diagnostics: Ephemeral connection metrics, WebSocket streaming status for Live Voice interactions, and quota error logs necessary to ensure platform reliability.',
        ],
      },
      {
        id: 'how-we-use-information',
        heading: '3. How We Use Your Information',
        paragraphs: [
          'We use the information collected solely to operate, improve, and secure the WesAI workspace:',
        ],
        bullets: [
          'Authenticating your access and ensuring your workspace is strictly tied to your Google identity.',
          'Fulfilling prompt processing, document reasoning, image generation, code execution, and Live audio sessions initiated by you.',
          'Injecting your saved Personal Intelligence context (when enabled) to customize and improve model responses.',
          'Persisting and synchronizing your conversation threads, artifacts, and preferences across devices.',
          'Monitoring system health, debugging operational failures, and enforcing strict rate limits and security boundaries.',
        ],
      },
      {
        id: 'no-data-sale',
        heading: '3a. Zero Data Selling & No Ad Tracking',
        paragraphs: [
          'WesAI does not sell, rent, or broker your Google account information, prompts, uploaded documents, or personal memories to third parties, data brokers, or advertising networks.',
        ],
      },
      {
        id: 'data-isolation-security',
        heading: '4. Database Architecture & Strict Tenant Isolation',
        paragraphs: [
          'WesAI implements a Zero-Trust security model backed by Cloud Firestore. Every user document, session thread, message, and personal memory is partitioned strictly under /users/{userId}.',
          'Cloud Firestore security rules mathematically enforce that access is granted exclusively when request.auth.uid matches the document owner UID. No user is permitted to read, list, update, or delete another user\'s private conversations, memories, or profile data.',
          'All application mutations require verified Google authentication tokens. Administrative dashboards and system allowlists are restricted to designated administrator credentials and cannot be enumerated by regular users.',
        ],
      },
      {
        id: 'ai-providers',
        heading: '5. AI Processing & Google Gemini API',
        paragraphs: [
          'To generate responses, interpret multimodal files, synthesize images, and provide real-time voice streaming, WesAI transmits necessary prompts and context to Google Gemini models (including Gemini 2.5 Flash, Gemini 3.5 Flash, and Gemini Live Native Audio preview models).',
          'All communications with the Gemini API occur through a secure, server-side proxy route. Your API keys are kept entirely on the server and are never transmitted to or accessible from client browser sessions.',
          'When Google Search grounding is active, search queries derived from your prompt are submitted to retrieve verified web citations. Data processed through the enterprise Gemini API is governed by Google Cloud terms and privacy documentation.',
        ],
      },
      {
        id: 'user-controls-deletion',
        heading: '6. User Controls, Data Export & Deletion Rights',
        paragraphs: [
          'We believe you should have absolute sovereignty over your conversation history and personal context:',
        ],
        bullets: [
          'Message & Session Deletion: You can delete individual messages or complete chat threads at any time. When deleted, documents are removed immediately from Firestore.',
          'Clear All Chats: You can wipe your entire conversation history in bulk from Settings > Data > Clear All Chats.',
          'Personal Intelligence Control: You can review, edit, or delete individual memory entries from the Memory vault, toggle automated memory suggestions off, or clear all saved memories with one click.',
          'Complete Data Export: You can download your complete conversation history and message metadata as a structured JSON archive at any time from Settings > Data > Export Data.',
          'Account & Data Purge: To request a complete deletion of your user profile and all associated database records, contact the administrator at ' + contactEmail + '.',
        ],
      },
      {
        id: 'cookies-local-storage',
        heading: '7. Local Storage & Client Caching',
        paragraphs: [
          'WesAI does not use third-party advertising cookies, cross-site trackers, or marketing surveillance tools.',
          'We utilize standard browser localStorage solely for client-side caching: maintaining an instant local fallback of your recent sessions for offline resilience, remembering your active theme (dark/light), and storing sidebar layout preferences.',
        ],
      },
      {
        id: 'policy-updates-contact',
        heading: '8. Updates to This Policy & Contact Information',
        paragraphs: [
          'We may update this Privacy Policy from time to time to reflect enhancements to WesAI features, data storage models, or legal requirements. Material changes will be indicated by the "Last updated" date at the top of this document.',
          'If you have questions, feedback, or data privacy requests regarding WesAI, please contact the administrator:',
          'Email: ' + contactEmail,
          'Subject line: Privacy Inquiry - WesAI',
        ],
      },
    ],
  },
  terms: {
    id: 'terms',
    title: 'WesAI Terms of Service',
    description: 'The terms, rules, and acceptable use guidelines governing your access to and interaction with the WesAI workspace.',
    lastUpdated,
    sections: [
      {
        id: 'acceptance',
        heading: '1. Acceptance of Terms',
        paragraphs: [
          'These Terms of Service ("Terms") constitute a legally binding agreement between you and WesAI ("we", "us", or "our"), operated by Wesley Quintero. By signing in, accessing, or using WesAI, you agree to comply with and be bound by these Terms.',
          'If you are using WesAI on behalf of an organization or entity, you represent that you have the authority to bind that entity to these Terms. If you do not agree, you must not access or use the Service.',
        ],
      },
      {
        id: 'service-description',
        heading: '2. Workspace Capabilities & AI Features',
        paragraphs: [
          'WesAI is an advanced AI productivity codex providing natural language chat, multimodal document analysis (PDF, DOCX, XLSX, PPTX, CSV, code, images), image generation, real-time Live voice streaming, interactive HTML artifact extraction, and persistent Personal Intelligence.',
          'We continually improve and iterate on the platform. Features, underlying AI models, computational limits, and available tools may be modified, updated, or retired as the platform evolves.',
        ],
      },
      {
        id: 'user-accounts',
        heading: '3. User Accounts & Access Security',
        paragraphs: [
          'Access to WesAI requires authenticating with a verified Google Account. You are responsible for safeguarding your credentials and for all activities that occur under your authenticated session.',
          'You agree to immediately notify us at ' + contactEmail + ' if you become aware of any unauthorized access to or security compromise involving your account.',
        ],
      },
      {
        id: 'acceptable-use',
        heading: '4. Acceptable Use & Prohibited Conduct',
        paragraphs: [
          'You agree to use WesAI responsibly and in full compliance with all applicable laws and regulations. You must not:',
        ],
        bullets: [
          'Violate Law or Rights: Generate, upload, or transmit content that is illegal, defamatory, infringing on intellectual property, harassing, or invasive of another person\'s privacy.',
          'Circumvent Security: Attempt to bypass authentication controls, probe or exploit security vulnerabilities, or circumvent Firestore security rules to access another user\'s private data partitions.',
          'Denial of Service & Quota Abuse: Deploy automated scripts, bots, or malicious payloads designed to exhaust API quotas, crash server endpoints, or interfere with system availability.',
          'Malicious Artifacts: Inject malicious scripts, phishing schemes, or exploit payloads into generated interactive HTML artifacts.',
          'High-Risk Reliance: Rely on AI-generated outputs as a substitute for qualified professional medical, legal, structural, or financial counsel.',
        ],
      },
      {
        id: 'intellectual-property',
        heading: '5. Intellectual Property & Content Ownership',
        paragraphs: [
          'Your Content: You retain full ownership and intellectual property rights in the text, files, images, documents, and data you submit to WesAI ("User Content"). You grant WesAI only the limited license necessary to process, store, and display your content to provide the requested workspace features.',
          'AI-Generated Output: To the extent permitted by applicable law and third-party provider terms, you own the rights to the text, code, and interactive artifacts generated by WesAI in response to your prompts.',
          'WesAI Platform: The WesAI brand, logos, visual identity, software codebase, system prompts, and custom interface elements remain the exclusive intellectual property of Wesley Quintero and WesAI.',
        ],
      },
      {
        id: 'ai-disclaimer',
        heading: '6. AI Output Disclaimer & Limitation of Liability',
        paragraphs: [
          'Generative AI models are probabilistic systems. Outputs may occasionally contain inaccuracies, hallucinations, outdated information, or unexpected results. You are solely responsible for reviewing and verifying the accuracy and appropriateness of any generated code, text, or data before relying upon it.',
          'To the maximum extent permitted by applicable law, WesAI and its operators provide the service "AS IS" and "AS AVAILABLE", without warranties of any kind, whether express or implied. WesAI shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of or inability to use the service.',
        ],
      },
      {
        id: 'termination',
        heading: '7. Suspension & Termination',
        paragraphs: [
          'You may stop using WesAI at any time and may purge your data through the application Settings. We reserve the right to suspend or terminate access to any account that engages in abusive conduct, attempts unauthorized data access, or violates these Terms.',
        ],
      },
      {
        id: 'governing-law',
        heading: '8. Governing Law & Dispute Resolution',
        paragraphs: [
          'These Terms are governed by and construed in accordance with the laws of the jurisdiction where the service is operated, without regard to its conflict of law provisions.',
          'Any disputes arising from or relating to these Terms or the service shall first be addressed through good-faith informal negotiations by contacting ' + contactEmail + '.',
        ],
      },
      {
        id: 'terms-updates-contact',
        heading: '9. Changes to Terms & Contact Information',
        paragraphs: [
          'We reserve the right to modify these Terms at any time. Continued use of WesAI after changes become effective constitutes acceptance of the revised Terms.',
          'For legal notices, questions, or permissions regarding these Terms of Service, please reach out to:',
          'Wesley Quintero / WesAI Codex Administration',
          'Email: ' + contactEmail,
          'Subject line: Terms of Service Inquiry - WesAI',
        ],
      },
    ],
  },
};
