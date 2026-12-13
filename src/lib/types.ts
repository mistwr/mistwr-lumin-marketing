export type Aspect = 'square' | 'feed' | 'story' | 'landscape';

export interface Autopilot {
  enabled: boolean;
  posts_per_week: number;
  batch_size: number;
  auto_approve: boolean;
  video_share: number;
  channels: string[]; // channel ids
  post_hours: number[];
  ads?: Partial<AdsAutopilot>;
}

export interface AdsAutopilot {
  enabled: boolean;
  max_daily_total: number;
  max_step_pct: number;
  auto_scale: boolean;
  auto_pause: boolean;
  auto_creatives: boolean;
}

export interface Brand {
  id: string;
  org_id: string;
  name: string;
  url: string | null;
  logo_url: string | null;
  colors: string[];
  fonts: string[];
  niche: string | null;
  tone: string | null;
  audience: string | null;
  pains: string[];
  value_props: string[];
  usps: string[];
  dos: string[];
  donts: string[];
  languages: string[];
  goal: string | null;
  dna: Record<string, unknown>;
  autopilot: Autopilot;
  status: 'new' | 'scanning' | 'ready' | 'error';
  created_at: string;
}

export interface Product {
  id: string;
  brand_id: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: string | null;
  url: string | null;
  image_url: string | null;
  active: boolean;
}

export interface Ref {
  id: string;
  org_id: string | null;
  brand_id: string | null;
  kind: 'image' | 'video' | 'email' | 'blog';
  name: string;
  niche: string;
  format: string;
  angle: string | null;
  blueprint: string;
  image_url: string | null;
  source: string;
  score: number;
}

export interface Asset {
  id: string;
  brand_id: string;
  kind: 'image' | 'carousel' | 'video' | 'email' | 'blog' | 'copy';
  status: 'generating' | 'ready' | 'failed';
  swipe: 'pending' | 'approved' | 'rejected' | 'saved';
  method: string;
  title: string | null;
  caption: string | null;
  hashtags: string[];
  copy: Record<string, unknown>;
  prompt: string | null;
  media: string[];
  html: string | null;
  markdown: string | null;
  language: string;
  aspect: string;
  angle: string | null;
  product_id: string | null;
  ref_id: string | null;
  parent_id: string | null;
  provider_job: string | null;
  error: string | null;
  created_at: string;
}

export interface Channel {
  id: string;
  brand_id: string;
  provider: 'facebook' | 'instagram' | 'linkedin' | 'tiktok' | 'meta_ads' | 'wordpress' | 'webhook' | 'resend';
  account_id: string;
  name: string | null;
  token_enc: string | null;
  refresh_enc: string | null;
  expires_at: string | null;
  meta: Record<string, unknown>;
}

export const LANGUAGES: { code: string; name: string }[] = [
  { code: 'pt-PT', name: 'Português (PT)' }, { code: 'pt-BR', name: 'Português (BR)' },
  { code: 'en', name: 'English' }, { code: 'es', name: 'Español' }, { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' }, { code: 'it', name: 'Italiano' }, { code: 'nl', name: 'Nederlands' },
  { code: 'pl', name: 'Polski' }, { code: 'ro', name: 'Română' }, { code: 'uk', name: 'Українська' },
  { code: 'ru', name: 'Русский' }, { code: 'tr', name: 'Türkçe' }, { code: 'ar', name: 'العربية' },
  { code: 'hi', name: 'हिन्दी' }, { code: 'zh', name: '中文' }, { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' }, { code: 'sv', name: 'Svenska' }, { code: 'da', name: 'Dansk' },
  { code: 'no', name: 'Norsk' }, { code: 'fi', name: 'Suomi' }, { code: 'el', name: 'Ελληνικά' },
  { code: 'cs', name: 'Čeština' }, { code: 'hu', name: 'Magyar' }, { code: 'bg', name: 'Български' },
  { code: 'he', name: 'עברית' }, { code: 'id', name: 'Bahasa Indonesia' }, { code: 'vi', name: 'Tiếng Việt' },
  { code: 'th', name: 'ไทย' },
];
// Qualquer outro código BCP-47 também funciona: a IA traduz para mais de 99 línguas.
