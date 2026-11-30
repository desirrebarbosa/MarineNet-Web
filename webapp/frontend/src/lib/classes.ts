export const CLASSES = ['machine','shrimp','crab','squat-lobster','sea-spider','fish','shark','ray','squid','octopus',
  'coral/sea-anemone','jellyfish','comb-jelly','sea-cucumber','urchin','starfish','crinoid','ragworm','tunicate','sponge'] as const
export const CLASS_COLORS = ['#B8C4CC','#FF8A7A','#FF6B4A','#FFB067','#F5D76E','#7FE3F0','#6FA8FF','#9C8CFF','#E58CFF','#FF7FBF',
  '#FF5C8A','#B6F0FF','#7CFFC4','#C9A27A','#D4FF6A','#FFD24A','#A8E06E','#FFA3D1','#8EF0E0','#F2C9A0'] as const
export const BACKGROUND = 255 // class-map value for background in every PNG the site reads

export type ClassName = (typeof CLASSES)[number]
