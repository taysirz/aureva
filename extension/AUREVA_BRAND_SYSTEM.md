# AUREVA — editable visual system

**Parent:** TOLEVU (`ŦØŁĒṼŪ ✦`)  
**Product:** AUREVA — a living digital companion for digital wellbeing and personal growth  
**Direction:** Colourful, playful, energetic and deeply human  
**Status:** Editable first pass. The palette is deliberately easy to change and is not a final brand lock.

## Product principle

The plant is the centre of AUREVA. It represents the person, and the experience should support the whole human life around the screen. The plant is not a productivity mascot or a punishment meter.

## Editable palette

The active UI palette is defined at the top of `aureva-refresh.css`:

| Token | Hex | Role |
|---|---|---|
| `--ar-bg` | `#F4EBDD` | Warm light canvas |
| `--ar-card` | `#FFF7EA` | Primary card surface |
| `--ar-card-2` | `#EDE0CC` | Secondary surface |
| `--ar-ink` | `#302547` | Main text |
| `--ar-plum` | `#302447` | Plant hero depth |
| `--ar-violet` | `#7556CF` | Actions and active UI |
| `--ar-lavender` | `#C4B3F0` | Growth and soft accents |
| `--ar-coral` | `#FF8878` | Warm energetic accent |
| `--ar-sun` | `#FFD06C` | Light and achievement accent |
| `--ar-sky` | `#A9DDE6` | Environmental / weather accent |
| `--ar-mint` | `#9ED7C3` | Care / vitality accent |

Change the tokens in one place to explore a different direction. Keep contrast accessible and retain a light, welcoming overall experience. Do not treat this palette as final without the user's approval.

## Experience hierarchy

1. Plant — dominant and visually expressive.
2. Outside world — real local weather and meaningful environmental guidance.
3. Digital life — active browsing time, useful-page time and points earned.
4. Care actions — movement, learning, creativity, connection, hydration and rest.
5. Focus, protection, planning and settings — available without crowding the home screen.

## Weather

- Weather means real outdoor conditions, never browsing mood.
- City is entered manually; do not request precise device location.
- Current temperature, condition, heat, UV, rain, wind and thunderstorm cues can inform short practical suggestions.
- Weather messages are informational tips, not official emergency alerts. Users should check local authority alerts for urgent conditions.
- Credit Open-Meteo in the interface with a clickable attribution link.
- The free API offering is limited to non-commercial use. Before commercial launch, obtain the appropriate Open-Meteo commercial licence/API access or replace the provider with one whose licence permits the intended use.

## Browsing points

- The panel distinguishes active foreground browser time from time credited as useful browsing.
- Useful browsing earns points under the existing capped/diminishing scoring model.
- Neutral or uncertain browsing is not automatically labelled as useful.
- A manual “Mark useful” correction is feedback only; it does not instantly award points or retroactively rewrite past time.
- Distracting browsing does not directly injure the plant or erase progress.

## TOLEVU relationship

TOLEVU remains the parent identity: technology, nature, luxury, light and enlightenment. AUREVA has its own warmer, more playful product expression. The parent and product should feel related without looking like the same interface.
