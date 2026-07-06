# CLAUDE.md

## Startup Sequence (Non-Negotiable)

At the start of **every task**, run this sequence before anything else:

1. Read the **Session Index** table below
2. Find the matching session in `sessions/`
3. Update existing session log **or** create a new one
4. Complete the task
5. Update the session log + Session Index
6. Run the Self-Feedback Loop

> Never skip steps 1–2. Never create a duplicate session file.

---

## Response Format

- Bullet points only — no prose
- Max **5 words** per bullet
- Sub-bullets allowed for grouping
- Every response starts with:


---

## Session Index

> Update this table after every response. One row per session. No detail — detail lives in `sessions/`.

### Active

| ID | Date | Topic | Status | Last Decision | Next Step |
|---|---|---|---|---|---|
| — | — | — | — | — | — |

### Paused

| ID | Date | Topic | Status | Last Decision | Next Step |
|---|---|---|---|---|---|
| — | — | — | — | — | — |

### Done

| ID | Date | Topic | Status | Last Decision | Next Step |
|---|---|---|---|---|---|
| 1 | 2026-07-05 | car-stuck-road-margin | done | ROAD_MARGIN 0.48→0.5 | none |
| 2 | 2026-07-05 | road-width-pedestrians-collision-camera | done | Car brakes on streetlight hit | user adds character-c..r glbs |
| 3 | 2026-07-05 | parked-vehicles-not-appearing | done | Moved spawn to road shoulders, see log | none |

---

## Session Log Format

File path: `sessions/YYYY-MM-DD-<topic>.md`

```markdown
# Session: <topic>
Date: YYYY-MM-DD
Status: active | paused | done

## Decisions
- [YYYY-MM-DD HH:MM] <Decision> — <reason>

## Attempts
- [YYYY-MM-DD HH:MM] <What was tried>

## Results
- [YYYY-MM-DD HH:MM] <Outcome>

## Next Steps
- [ ] <Action item>

## Self-Feedback Log
- [YYYY-MM-DD HH:MM] Score: X/5 | <what worked> | <what to fix>
```

Update the log **incrementally** — not just at the end.

---

## Self-Feedback Loop

Run after every response. Log results in `## Self-Feedback Log` of the active session.

| Dimension | Check |
|---|---|
| Instruction adherence | All rules followed? |
| Session hygiene | Index checked before acting? |
| Log completeness | Session + index updated? |
| Decision clarity | Decisions have reasons? |
| Next steps | Actions specific and clear? |

**Score each 1–5. Average = response score.**

```
Score: <avg>/5 | ✅ <what worked> | ⚠️ <what to fix next turn>
```

If any dimension scores < 3 → flag it in the session log and fix it before proceeding next turn.

---

## Quick Reference

```
TASK START  → read Session Index → load session → update/create log
DURING      → update session log incrementally
TASK END    → update Session Index row → run self-feedback → log score
SCORE < 3   → flag dimension → fix next response
```