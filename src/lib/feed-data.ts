export type FeedPost = {
  id: string;
  organisation: { name: string; avatarUrl?: string };
  publishedAt: string;
  text: string;
  media?: { url: string; alt: string; width: number; height: number };
};

export type SamplePost = {
  organisationName: string;
  hoursAgo: number;
  text: string;
  imageUrl?: string | null;
  imageAlt?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
};

const SIMULATED_DELAY_MS = 350;

// This is the one place a real backend call replaces the sample data.
// Return posts in the order the backend recommends; never sort them here.
export async function fetchFeed(samples: SamplePost[]): Promise<FeedPost[]> {
  await new Promise<void>((resolve) => setTimeout(resolve, SIMULATED_DELAY_MS));
  return samples.map((sample, index) => {
    const post: FeedPost = {
      id: `post-${index + 1}`,
      organisation: { name: sample.organisationName },
      publishedAt: new Date(
        Date.now() - sample.hoursAgo * 3600000,
      ).toISOString(),
      text: sample.text,
    };
    if (sample.imageUrl) {
      post.media = {
        url: sample.imageUrl,
        alt: sample.imageAlt ?? '',
        width: sample.imageWidth ?? 1600,
        height: sample.imageHeight ?? 1200,
      };
    }
    return post;
  });
}

export function relativeTime(iso: string, nowMs: number): string {
  const diffMs = nowMs - new Date(iso).getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return `${days} d ago`;
}
