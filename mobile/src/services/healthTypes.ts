export type HealthTrend = 'up' | 'down' | 'flat' | 'unknown';

export interface QuantitySummary {
  id: string;
  unit: string;
  latest: number | null;
  avg_7d: number | null;
  avg_30d: number | null;
  trend: HealthTrend;
}

export interface ClinicalItem {
  name: string;
  detail?: string;
  date?: string;
}

export interface HealthContextPayload {
  generated_at: string;
  types_requested: number;
  characteristics?: {
    age_years?: number;
    biological_sex?: string;
    blood_type?: string;
    fitzpatrick_skin_type?: string;
    wheelchair_use?: string;
  };
  metrics?: QuantitySummary[];
  sleep?: {
    last_hours: number | null;
    avg_7d: number | null;
    avg_30d: number | null;
    trend: HealthTrend;
  };
  mindful?: {
    minutes_7d: number | null;
    minutes_30d: number | null;
    trend: HealthTrend;
  };
  workouts?: {
    count_7d: number;
    count_30d: number;
    minutes_7d: number;
    minutes_30d: number;
    recent: Array<{
      activity: string;
      minutes: number | null;
      energy_kcal: number | null;
      distance_m: number | null;
      date: string;
    }>;
    activities?: Array<{ activity: string; count: number; minutes: number; minutes_7d: number }>;
  };
  cycle?: Array<{ id: string; count_30d: number; latest?: string; latest_at?: string }>;
  categories?: Array<{ id: string; count_30d: number; latest?: string; latest_at?: string }>;
  activity_rings?: {
    move_kcal_7d_avg: number | null;
    exercise_min_7d_avg: number | null;
    stand_hours_7d_avg: number | null;
  };
  clinical?: Partial<Record<
    | 'allergies'
    | 'conditions'
    | 'immunizations'
    | 'labs'
    | 'medications'
    | 'procedures'
    | 'vitals'
    | 'coverage'
    | 'notes',
    ClinicalItem[]
  >>;
  medications?: {
    names: string[];
    recent_doses: Array<{ name?: string; status?: string; at?: string }>;
  };
  ecg?: {
    classification?: string;
    average_heart_rate_bpm?: number;
    symptoms?: string;
    date?: string;
  };
  state_of_mind?: {
    valence?: string;
    labels?: string[];
    date?: string;
  };
}
