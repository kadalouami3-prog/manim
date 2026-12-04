import { createClient } from "@/lib/supabase/server";

export interface MyAchievement {
  id: string;
  code: string;
  name_ar: string;
  name_fr: string | null;
  name_en: string | null;
  description_ar: string | null;
  description_fr: string | null;
  description_en: string | null;
  icon: string;
  metric: string;
  threshold: number;
  reward_points: number;
  progress: number;
  earned_at: string | null;
}

export interface MyChallenge {
  id: string;
  title: string;
  description: string | null;
  metric: "lessons_completed" | "exercises_attempted" | "exams_submitted" | "points_earned";
  target: number;
  reward_points: number;
  starts_at: string;
  ends_at: string;
  progress: number;
  completed: boolean;
}

export async function loadMyChallenges() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_challenges");
  return { challenges: (data ?? []) as MyChallenge[], error };
}

export async function loadMyAchievements() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_achievements");
  return { achievements: (data ?? []) as MyAchievement[], error };
}
