import { slugify } from '../lib/training'
import type { Equipment, Exercise, Muscle } from './types'

type Entry = readonly [name: string, equipment: Equipment]

/** Catálogo base (nombres estilo Hevy). Los ids son estables: slug del nombre. */
const GROUPS: ReadonlyArray<readonly [Muscle, readonly Entry[]]> = [
  [
    'Pecho',
    [
      ['Bench Press (Barbell)', 'Barra'],
      ['Bench Press (Dumbbell)', 'Mancuerna'],
      ['Bench Press (Smith Machine)', 'Smith'],
      ['Incline Bench Press (Barbell)', 'Barra'],
      ['Incline Bench Press (Dumbbell)', 'Mancuerna'],
      ['Incline Bench Press (Smith Machine)', 'Smith'],
      ['Decline Bench Press (Barbell)', 'Barra'],
      ['Chest Press (Machine)', 'Máquina'],
      ['Incline Chest Press (Machine)', 'Máquina'],
      ['Chest Fly (Dumbbell)', 'Mancuerna'],
      ['Chest Fly (Machine)', 'Máquina'],
      ['Cable Fly (Cable)', 'Cable'],
      ['Low Cable Fly Crossovers (Cable)', 'Cable'],
      ['Push Up', 'Peso corporal'],
      ['Chest Dip', 'Peso corporal'],
    ],
  ],
  [
    'Espalda alta',
    [
      ['Bent Over Row (Barbell)', 'Barra'],
      ['T Bar Row', 'Barra'],
      ['Seated Cable Row (Cable)', 'Cable'],
      ['Iso-Lateral Row (Machine)', 'Máquina'],
      ['Chest Supported Row (Dumbbell)', 'Mancuerna'],
      ['Face Pull (Cable)', 'Cable'],
      ['Shrug (Barbell)', 'Barra'],
      ['Shrug (Dumbbell)', 'Mancuerna'],
      ['Rack Pull (Barbell)', 'Barra'],
    ],
  ],
  [
    'Dorsales',
    [
      ['Lat Pulldown (Cable)', 'Cable'],
      ['Close Grip Lat Pulldown (Cable)', 'Cable'],
      ['Single Arm Lat Pulldown (Cable)', 'Cable'],
      ['Straight Arm Pulldown (Cable)', 'Cable'],
      ['Pull Up', 'Peso corporal'],
      ['Chin Up', 'Peso corporal'],
      ['Assisted Pull Up (Machine)', 'Máquina'],
      ['Dumbbell Row (Dumbbell)', 'Mancuerna'],
      ['Seated Row (Machine)', 'Máquina'],
    ],
  ],
  [
    'Lumbar',
    [
      ['Deadlift (Barbell)', 'Barra'],
      ['Back Extension', 'Peso corporal'],
      ['Back Extension (Machine)', 'Máquina'],
      ['Good Morning (Barbell)', 'Barra'],
    ],
  ],
  [
    'Hombros',
    [
      ['Overhead Press (Barbell)', 'Barra'],
      ['Overhead Press (Dumbbell)', 'Mancuerna'],
      ['Overhead Press (Smith Machine)', 'Smith'],
      ['Shoulder Press (Machine)', 'Máquina'],
      ['Arnold Press (Dumbbell)', 'Mancuerna'],
      ['Lateral Raise (Dumbbell)', 'Mancuerna'],
      ['Lateral Raise (Cable)', 'Cable'],
      ['Single Arm Lateral Raise (Cable)', 'Cable'],
      ['Lateral Raise (Machine)', 'Máquina'],
      ['Front Raise (Dumbbell)', 'Mancuerna'],
      ['Front Raise (Cable)', 'Cable'],
      ['Rear Delt Reverse Fly (Dumbbell)', 'Mancuerna'],
      ['Rear Delt Reverse Fly (Machine)', 'Máquina'],
      ['Upright Row (Barbell)', 'Barra'],
    ],
  ],
  [
    'Bíceps',
    [
      ['Bicep Curl (Barbell)', 'Barra'],
      ['Bicep Curl (Dumbbell)', 'Mancuerna'],
      ['Bicep Curl (Cable)', 'Cable'],
      ['EZ Bar Curl (Barbell)', 'Barra'],
      ['Hammer Curl (Dumbbell)', 'Mancuerna'],
      ['Hammer Curl (Cable)', 'Cable'],
      ['Preacher Curl (Dumbbell)', 'Mancuerna'],
      ['Preacher Curl (Barbell)', 'Barra'],
      ['Preacher Curl (Machine)', 'Máquina'],
      ['Incline Curl (Dumbbell)', 'Mancuerna'],
      ['Concentration Curl (Dumbbell)', 'Mancuerna'],
      ['Spider Curl (Dumbbell)', 'Mancuerna'],
    ],
  ],
  [
    'Tríceps',
    [
      ['Triceps Pushdown (Cable)', 'Cable'],
      ['Single Arm Triceps Pushdown (Cable)', 'Cable'],
      ['Triceps Rope Pushdown (Cable)', 'Cable'],
      ['Overhead Triceps Extension (Cable)', 'Cable'],
      ['Overhead Triceps Extension (Dumbbell)', 'Mancuerna'],
      ['Skullcrusher (Barbell)', 'Barra'],
      ['Skullcrusher (Dumbbell)', 'Mancuerna'],
      ['Close Grip Bench Press (Barbell)', 'Barra'],
      ['Triceps Dip', 'Peso corporal'],
      ['Triceps Kickback (Dumbbell)', 'Mancuerna'],
      ['Triceps Extension (Machine)', 'Máquina'],
    ],
  ],
  [
    'Antebrazos',
    [
      ['Wrist Curl (Barbell)', 'Barra'],
      ['Reverse Wrist Curl (Barbell)', 'Barra'],
      ['Reverse Curl (Barbell)', 'Barra'],
      ["Farmer's Walk (Dumbbell)", 'Mancuerna'],
    ],
  ],
  [
    'Abdominales',
    [
      ['Cable Crunch', 'Cable'],
      ['Crunch', 'Peso corporal'],
      ['Crunch (Machine)', 'Máquina'],
      ['Hanging Leg Raise', 'Peso corporal'],
      ['Hanging Knee Raise', 'Peso corporal'],
      ['Leg Raise', 'Peso corporal'],
      ['Plank', 'Peso corporal'],
      ['Side Plank', 'Peso corporal'],
      ['Ab Wheel Rollout', 'Otro'],
      ['Russian Twist', 'Peso corporal'],
      ['Decline Sit Up', 'Peso corporal'],
      ['Woodchopper (Cable)', 'Cable'],
    ],
  ],
  [
    'Cuádriceps',
    [
      ['Squat (Barbell)', 'Barra'],
      ['Front Squat (Barbell)', 'Barra'],
      ['Squat (Smith Machine)', 'Smith'],
      ['Hack Squat (Machine)', 'Máquina'],
      ['Pendulum Squat (Machine)', 'Máquina'],
      ['Leg Press (Machine)', 'Máquina'],
      ['Leg Extension (Machine)', 'Máquina'],
      ['Bulgarian Split Squat (Dumbbell)', 'Mancuerna'],
      ['Lunge (Dumbbell)', 'Mancuerna'],
      ['Walking Lunge (Dumbbell)', 'Mancuerna'],
      ['Goblet Squat (Kettlebell)', 'Kettlebell'],
      ['Step Up (Dumbbell)', 'Mancuerna'],
    ],
  ],
  [
    'Isquiotibiales',
    [
      ['Lying Leg Curl (Machine)', 'Máquina'],
      ['Seated Leg Curl (Machine)', 'Máquina'],
      ['Romanian Deadlift (Barbell)', 'Barra'],
      ['Romanian Deadlift (Dumbbell)', 'Mancuerna'],
      ['Straight Leg Deadlift', 'Barra'],
      ['Nordic Hamstring Curl', 'Peso corporal'],
    ],
  ],
  [
    'Glúteos',
    [
      ['Hip Thrust (Barbell)', 'Barra'],
      ['Hip Thrust (Machine)', 'Máquina'],
      ['Glute Bridge', 'Peso corporal'],
      ['Cable Pull Through (Cable)', 'Cable'],
      ['Glute Kickback (Machine)', 'Máquina'],
      ['Glute Kickback (Cable)', 'Cable'],
      ['Sumo Deadlift (Barbell)', 'Barra'],
    ],
  ],
  ['Aductores', [['Hip Adduction (Machine)', 'Máquina']]],
  [
    'Abductores',
    [
      ['Hip Abduction (Machine)', 'Máquina'],
      ['Hip Abduction (Cable)', 'Cable'],
      ['Lateral Band Walk', 'Banda'],
    ],
  ],
  [
    'Pantorrillas',
    [
      ['Standing Calf Raise (Smith Machine)', 'Smith'],
      ['Standing Calf Raise (Machine)', 'Máquina'],
      ['Seated Calf Raise (Machine)', 'Máquina'],
      ['Calf Press (Machine)', 'Máquina'],
      ['Single Leg Calf Raise', 'Peso corporal'],
    ],
  ],
  [
    'Cardio',
    [
      ['Treadmill', 'Máquina'],
      ['Stationary Bike', 'Máquina'],
      ['Elliptical Trainer', 'Máquina'],
      ['Rowing Machine', 'Máquina'],
      ['Stair Climber', 'Máquina'],
      ['Jump Rope', 'Otro'],
      ['Walking', 'Peso corporal'],
    ],
  ],
  [
    'Cuerpo completo',
    [
      ['Burpee', 'Peso corporal'],
      ['Kettlebell Swing (Kettlebell)', 'Kettlebell'],
      ['Thruster (Barbell)', 'Barra'],
      ['Battle Ropes', 'Otro'],
    ],
  ],
]

export const EXERCISE_CATALOG: readonly Exercise[] = GROUPS.flatMap(([muscle, entries]) =>
  entries.map(([name, equipment]) => ({
    id: slugify(name),
    name,
    muscle,
    equipment,
    isCustom: false,
    archived: false,
  })),
)

export function catalogId(name: string): string {
  return slugify(name)
}
