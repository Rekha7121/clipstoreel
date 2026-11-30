
export type Platform =
  | "YouTube"
  | "Instagram"
  | "Facebook"
  | "LinkedIn";

export type PostStatus =
  | "Draft"
  | "Scheduled"
  | "Published"
  | "Failed";

export interface ContentPost {
  id: string;
  title: string;
  description: string;
  hashtags: string;
  platforms: Platform[];
  videoName: string;
  videoUrl: string;
  thumbnailName: string;
  thumbnailUrl: string;
  scheduledAt: string | null;
  status: PostStatus;
  createdAt: string;
}

export interface DashboardStats {
  total: number;
  scheduled: number;
  published: number;
  drafts: number;
}

export interface CreatePostData {
  title: string;
  description: string;
  hashtags: string;
  platforms: Platform[];
  scheduledAt: string;
  status: PostStatus;
  video: File;
  thumbnail: File | null;
}
