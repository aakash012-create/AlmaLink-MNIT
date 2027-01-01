export type VerificationStatus = "verified_student" | "verified_alumni" | "pending" | "unverified";
export type UserRole = "student" | "postgraduate" | "alumni" | "mentor" | "moderator" | "admin";
export type ThemeMode = "rajasthan" | "blueprint" | "dark";

export interface MemberProfile {
  id: string;
  user_id: string;
  display_name: string;
  headline: string;
  department: string;
  degree: string;
  admission_year: number | null;
  graduation_year: number | null;
  academic_status: string;
  hostel: string;
  bio: string;
  skills: string[];
  interests: string[];
  avatar_url?: string;
  profile_visibility: "public" | "connections" | "private";
  role: UserRole;
  verification_status: VerificationStatus;
  email: string | null;
}

export interface PostMediaItem {
  id: string;
  storage_key: string;
  media_url: string;
  playback_url: string;
  media_type: "image" | "video";
  content_type: string;
  size_bytes: number;
}

export interface FeedPost {
  id: string;
  author_id: string;
  author_name: string;
  author_department: string;
  author_avatar_url?: string;
  author_verification: VerificationStatus;
  post_type: "update" | "question" | "opportunity" | "story" | "project";
  title: string;
  body: string;
  link_url?: string;
  tags: string[];
  media?: PostMediaItem[];
  likes_count: number;
  comments_count: number;
  is_liked: boolean;
  is_bookmarked: boolean;
  created_at: string;
}

export interface MentorItem {
  id: string;
  user_id: string;
  display_name: string;
  department: string;
  headline: string;
  verification_status: VerificationStatus;
  is_available: boolean;
  topics: string[];
  availability_note: string;
}

export interface AlumniItem {
  id: string;
  user_id: string;
  display_name: string;
  department: string;
  graduation_year: number | null;
  verification_status: VerificationStatus;
  current_company: string;
  current_role: string;
  location: string;
  career_story: string;
  open_to_mentor: boolean;
  open_to_refer: boolean;
}

export interface OpportunityItem {
  id: string;
  creator_name: string;
  title: string;
  organization: string;
  category: "internship" | "job" | "hackathon" | "research" | "referral";
  location: string;
  description: string;
  source_url: string;
  deadline: string | null;
  is_saved: boolean;
  has_applied: boolean;
}

export interface PinnedMessagePreview {
  id: string;
  sender_name: string;
  body: string;
}

export interface ConversationItem {
  id: string;
  is_group?: boolean;
  is_broadcast?: boolean;
  name?: string;
  created_by?: string | null;
  is_request: boolean;
  pinned_message?: PinnedMessagePreview | null;
  unread_count?: number;
  members: { user_id: string; display_name: string; avatar_url?: string; accepted: boolean; is_admin?: boolean; is_muted?: boolean; last_read_at?: string | null }[];
  last_message: { sender_name: string; body: string; created_at: string } | null;
}

export interface ChatAttachment {
  id: string;
  kind: "image" | "video" | "audio" | "file";
  file_name: string;
  content_type: string;
  size_bytes: number;
  url: string;
}

export interface ReplyPreview {
  id: string;
  sender_name: string;
  body: string;
  kind: "image" | "video" | "audio" | "file" | null;
  is_deleted: boolean;
}

export interface MessageReactionItem {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar_url?: string;
  body: string;
  reply_to?: string | null;
  reply_preview?: ReplyPreview | null;
  attachments?: ChatAttachment[];
  reactions?: MessageReactionItem[];
  edited_at?: string | null;
  is_deleted?: boolean;
  created_at: string;
}

export interface CampusEvent {
  id: string;
  organizer_name: string;
  title: string;
  description: string;
  venue: string;
  starts_at: string;
  registrations_count: number;
  is_registered: boolean;
}

export interface ProjectItem {
  id: string;
  owner_name: string;
  title: string;
  summary: string;
  required_skills: string[];
  status: string;
}

export interface MarketplaceItem {
  id: string;
  seller_name: string;
  title: string;
  category: string;
  price_inr: number;
  condition: string;
  description: string;
}

export interface LostFoundItem {
  id: string;
  reporter_name: string;
  item_type: "lost" | "found";
  title: string;
  location_description: string;
  description: string;
  status: "open" | "recovered";
}

export interface KnowledgeItem {
  id: string;
  author_name: string;
  kind: "qa" | "resource" | "interview";
  subject: string;
  title: string;
  body: string;
  upvotes: number;
}

export interface MemoryItem {
  id: string;
  author_name: string;
  batch_year: number;
  campus_spot: string;
  title: string;
  story: string;
}

export interface AdItem {
  id: string;
  sponsor_name: string;
  title: string;
  body: string;
  image_url: string;
  cta_label: string;
  target_url: string;
  placement: "all" | "feed_inline" | "chat_list" | "sidebar_rail" | "mobile_banner";
  priority: number;
}

export interface ReelCommentItem {
  id: string;
  reel: string;
  author_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

export interface ReelItem {
  id: string;
  author_id: string;
  author_name: string;
  author_department: string;
  author_avatar_url?: string;
  caption: string;
  campus_spot: string;
  video_url: string;
  playback_url: string;
  likes_count: number;
  comments_count?: number;
  is_liked: boolean;
  is_bookmarked?: boolean;
  created_at: string;
}

export type StoryBgStyle = "sunset" | "indigo" | "ocean" | "emerald" | "berry" | "gold";

export interface StoryItem {
  id: string;
  author_id: string;
  author_name: string;
  author_avatar_url?: string;
  caption: string;
  campus_spot: string;
  bg_style: StoryBgStyle;
  media_url: string;
  is_viewed: boolean;
  views_count: number;
  created_at: string;
  expires_at: string;
}

export interface StoryGroup {
  author_id: string;
  author_name: string;
  author_avatar_url?: string;
  is_mine: boolean;
  has_unseen: boolean;
  latest_at: string;
  stories: StoryItem[];
}

export interface PollOptionItem {
  id: string;
  text: string;
  votes_count: number;
  percentage: number;
}

export interface PollItem {
  id: string;
  conversation: string | null;
  author_id: string;
  author_name: string;
  author_avatar_url?: string;
  question: string;
  is_active: boolean;
  options: PollOptionItem[];
  total_votes: number;
  my_option_id: string | null;
  created_at: string;
}

export type PingCategory = "hangout" | "ride" | "study" | "sports" | "canteen";

export interface CampusPingItem {
  id: string;
  author_id: string;
  author_name: string;
  author_department: string;
  author_avatar_url?: string;
  category: PingCategory;
  title: string;
  location: string;
  when_label: string;
  max_people: number | null;
  note: string;
  joined_count: number;
  is_joined: boolean;
  is_full: boolean;
  participants: { user_id: string; display_name: string; avatar_url?: string }[];
  created_at: string;
  expires_at: string;
}
