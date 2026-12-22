<!-- Lead design spec written by Gemini (gemini-3.5-flash-lite, free tier; gemini-4-hydrogen returned 503 four times) from screenshots of the demo admin. Implemented in admin.html. Developer notes at the end list every deviation and why. -->

# BARBER JUNIOR UI/UX REDESIGN SPECIFICATION

## 1. Breakpoints & Grid Matrix

| Breakpoint | Viewport Width | Sidebar (Expanded / Collapsed) | Main Area Max-Width | Content Padding | Grid Columns | Gutters |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Mobile** | 390px | Hidden (Bottom Bar: 64px) | 100% | 16px | 1 column | 12px |
| **Tablet** | 768px | 72px (Icons only) | 100% | 20px | 12-col grid (1-2 cols per card) | 16px |
| **Laptop** | 1024px | 260px / 72px | 1024px | 24px | 12-col grid | 20px |
| **Desktop** | 1366px | 260px / 72px | 1366px | 32px | 12-col grid (3 cols: Lyoum + Right Col) | 24px |
| **Wide** | 1920px | 260px / 72px | 1600px | 40px | 12-col grid (3 cols + max constraint) | 28px |

---

## 2. Typography Scale

Font Family: `Plus Jakarta Sans` (Latin), `Cairo` / `Noto Kufi Arabic` (Arabic RTL).

| Token | Font Size | Line Height | Font Weight | Usage |
| :--- | :--- | :--- | :--- | :--- |
| **Display** | 28px | 36px | 700 | Hero time, KPI primary numbers |
| **H1** | 22px | 28px | 700 | Page titles ("Mbrouk l-3chiya") |
| **H2** | 18px | 24px | 600 | Section headers ("Khasshom validation") |
| **H3** | 16px | 22px | 600 | Card titles, modal headers |
| **Body** | 14px | 20px | 400 | General text, client names, services |
| **Label** | 12px | 16px | 500 | Metadata, helper texts, table headers |
| **Small** | 11px | 14px | 400 | Captions, timestamps, badges |

---

## 3. Spacing Scale (Tokens)

| Token | Value | Usage |
| :--- | :--- | :--- |
| `--space-1` | 4px | Tight inner spacing (badges, pill padding) |
| `--space-2` | 8px | Gap between icon and text, small button gaps |
| `--space-3` | 12px | Card internal element spacing |
| `--space-4` | 16px | Standard card padding (mobile), grid row gap |
| `--space-5` | 20px | Standard card padding (desktop), section gap |
| `--space-6` | 24px | Container padding, major section margins |
| `--space-8` | 32px | Page margins at large viewports |

---

## 4. Color Tokens (Dark & Light Themes)

| Token | Dark Theme (`data-theme="dark"`) | Light Theme (`data-theme="light"`) |
| :--- | :--- | :--- |
| `--bg` | `#090A0D` | `#F4F5F8` |
| `--surface` | `#101115` | `#FFFFFF` |
| `--card` | `#15161C` | `#FFFFFF` |
| `--card-2` | `#1C1E25` | `#F0F2F6` |
| `--border` | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0.08)` |
| `--text` | `#F5F5F5` | `#111318` |
| `--text-2` | `#92949E` | `#686B76` |
| `--gold` | `#D4AF37` | `#B89728` |
| `--gold-light` | `#F0D58A` | `#3A2E0C` |
| `--gold-soft` | `rgba(212, 175, 55, 0.12)` | `rgba(184, 151, 40, 0.08)` |
| `--success` | `#16B86A` | `#108049` |
| `--success-soft`| `rgba(22, 184, 106, 0.15)` | `rgba(16, 128, 73, 0.1)` |
| `--danger` | `#E05252` | `#C53030` |
| `--danger-soft` | `rgba(224, 82, 82, 0.15)` | `rgba(197, 48, 48, 0.1)` |
| `--whatsapp` | `#25D366` | `#22BF5B` |

*Shadows:* `--shadow-sm: 0 2px 4px rgba(0, 0, 0, 0.2);` `--shadow-md: 0 8px 24px rgba(0, 0, 0, 0.3);`

---

## 5. Card Anatomy

All cards use `border-radius: 14px; border: 1px solid var(--border); background: var(--card);`.

*   **KPI Card:** Padding 16px. Top label (text-2, 12px), middle big value (Display 24px, gold), bottom trend indicator (success/danger).
*   **Next-Client Hero Card ("L-client jay"):** Padding 20px. Background: subtle linear-gradient from `var(--gold-soft)` to `var(--card)`. Top row: time (28px bold gold) + badge "F 1h00". Middle: Client name (H2), service + barber. Bottom action bar: Primary action button ("Ja · Khelless"), secondary ("Majach"), WhatsApp icon button.
*   **Appointment Card:** Padding 14px 16px. Left: Time (14px bold) + duration (12px text-2). Middle: Client initials avatar (36px circle, accent fill), Name + Service + Price + Barber tag. Right: Status pill + Action buttons (Ja, Majach, Lgha, Phone, WhatsApp, 3-dot menu).
*   **Pending Card ("Khasshom validation"):** Padding 16px. Top: Time + client name + "en attente" pill. Middle: Service + Price + Barber. Bottom buttons: `Valider` (success) / `Refuser` (danger) + contact icons.
*   **Team Card:** Padding 16px. Top: Barber avatar + Name + Status dot (Green = Actif). Bottom: RDV count + total DH generated.
*   **Stats Panel:** Padding 20px. Header with segmented tabs (`Simana`, `Chhar`, `Chhar li fat`, `30 yawm`), central SVG bar chart, summary metrics underneath.

---

## 6. Button Hierarchy

| Button Type | Height | Padding (X / Y) | Radius | Font Style | Background / Border | Hover State |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Primary (Gold)** | 40px | 16px / 8px | 10px | 14px / 600 | `var(--gold)` / text `#000` | Brighten 10% (`#E5C158`) |
| **Secondary** | 40px | 16px / 8px | 10px | 14px / 500 | `var(--card-2)` / `var(--border)` | `background: var(--border)` |
| **Success** | 36px | 12px / 6px | 8px | 13px / 600 | `var(--success-soft)` / text `var(--success)` | Solid `var(--success)` / text `#fff` |
| **Danger** | 36px | 12px / 6px | 8px | 13px / 600 | `var(--danger-soft)` / text `var(--danger)` | Solid `var(--danger)` / text `#fff` |
| **WhatsApp** | 40px | 14px / 8px | 10px | 14px / 600 | `var(--whatsapp)` / text `#000` | Opacity 0.9 |
| **Icon Button** | 36px | 8px / 8px | 8px | 14px | `var(--card-2)` / `var(--border)` | `background: var(--border)` |

*Active state:* `transform: scale(0.97);`. *Disabled state:* `opacity: 0.4; pointer-events: none;`.

---

## 7. States & Feedback

*   **Status Pills:**
    *   `confirmé`: bg `var(--success-soft)`, text `var(--success)`
    *   `en attente`: bg `var(--gold-soft)`, text `var(--gold)`
    *   `venu`: bg `rgba(59, 130, 246, 0.15)`, text `#3B82F6`
    *   `absent` / `majach`: bg `var(--danger-soft)`, text `var(--danger)`
    *   `annulé` / `lgha`: bg `rgba(146, 148, 158, 0.15)`, text `var(--text-2)`
*   **Empty States:** Centered illustration icon (48px, text-2), bold title, helper description text, optional action button.
*   **Loading Skeleton:** Animated linear gradient pulse (`background: linear-gradient(90deg, var(--card) 25%, var(--card-2) 50%, var(--card) 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite;`).
*   **Toast Notification:** Fixed bottom-right (top-right on mobile). Height 48px, padding 12px 20px, radius 10px, shadow `var(--shadow-md)`. Auto-dismisses in 4s.

---

## 8. Layout per Tab (Desktop 1366px / Mobile 390px)

*   **Lyoum (Dashboard):**
    *   *Desktop (1366px+):* 3-column asymmetric grid. Left & Middle (Col 1-8): Welcome header, Next Client Hero Card, 4 KPI Cards, Validation section, Schedule list, Reminders, Waiting list. Right Column (Col 9-12): Team Today, Statistics Mini-Panel, Referral Promo, Unpaid alert.
    *   *Mobile (390px):* Single continuous column stack in logical priority: Welcome -> Next Client -> KPIs -> Validation -> Schedule -> Team -> Stats.
*   **Planning:** Full interactive weekly calendar grid with barber columns (Anas, Hamza) and time rows (10h - 20h). Mobile: horizontal date scroller + single barber vertical timeline.
*   **Zbon (Clients):** Search bar at top, followed by 2-column card grid (Desktop) or single column (Mobile) showing client history, total spend, and visit counts.
*   **Flous (Finances):** Tabbed sub-navigation (`Résumé`, `Caisse`, `Statistiques`). Financial metric cards on top, transaction tables below with pagination.
*   **Plus (More Menu):** Grid of settings modules (Services, Team, Schedule, Statistics, Referral, Website Photos).
*   **Salon Settings & Boutique:** Clean form layout with labeled inputs, toggle switches, and sticky save bar at the bottom.

---

## 9. Sidebar & Top Bar Anatomy

*   **Top Bar:** Height 64px. Background `var(--surface)`. Contains: Global search input (width 280px on desktop), Salon Name text, Open Public Site link, Refresh button, Notification bell (with red badge count), Theme toggle switch, Logout button.
*   **Sidebar (Desktop Expanded):** Width 260px. Logo at top (height 64px). Navigation items (height 44px, padding 0 16px, radius 8px): Lyoum, Planning, Zbon, Flous, Plus. Active item gets `background: var(--gold-soft); color: var(--gold); font-weight: 600;`. Bottom: Salon profile card.
*   **Sidebar (Collapsed):** Width 72px. Icons centered, text labels hidden with tooltips on hover.

---

## 10. Top 10 Implementation Priorities

1.  **Remove conflicting body/container constraints:** Clean up body zoom hacks, standardize max-width to 1600px, and eliminate horizontal scrolling across all viewports.
2.  **Fix Desktop Grid layout on Lyoum:** Implement proper 12-column CSS Grid separating the main schedule stream from the right sidebar panel (team & stats).
3.  **Implement Design Tokens (CSS Custom Properties):** Inject the precise hex values for dark and light themes (`--bg`, `--surface`, `--card`, `--gold`, etc.).
4.  **Refine Typography and Scale:** Apply `Plus Jakarta Sans` with correct font weights and line heights matching the scale table.
5.  **Rebuild Card Components:** Standardize padding (16–20px), border-radius (14px), and subtle borders across all cards (KPIs, Schedule, Validation).
6.  **Upgrade Button Hierarchy:** Unify heights (40px primary, 36px secondary/actions), padding, and active/hover feedback states.
7.  **Harmonize Status Pills:** Ensure consistent padding (4px 8px), rounded corners (6px), and high-contrast text/background color pairs.
8.  **Optimize Mobile Viewport:** Restructure bottom tab bar (64px fixed) and enforce touch targets $\ge$ 44px for all mobile interactive elements.
9.  **Theme Toggle Integration:** Wire up the top bar light/dark theme toggle to dynamically swap theme CSS variables.
10. **Polish Micro-Interactions & Spacing:** Add smooth transitions (`0.2s ease`) for hover states, modal popups, and toast notifications.

---

## Developer notes — deviations from the spec (and why)

| Spec item | Implemented | Reason |
| :--- | :--- | :--- |
| Body 14px, label 12px, small 11px | Body 15px (16px ≥1440), labels/meta 13px minimum, small text 13px | Client's main complaint is readability; the previous pass set a 14px floor. 11–12px text was rejected. Hierarchy ratios kept. |
| Primary/secondary buttons 40px, success/danger 36px, icon buttons 36px | All interactive targets ≥ 44px (primary hero actions 52px) | 44px touch targets are a hard requirement (spec §10.8 agrees). Radius 10px kept. |
| `venu` pill blue `#3B82F6` | `venu` = solid success green, `confirmé` = soft green | Blue is outside the client palette; green = positive (client brief). |
| Planning "weekly calendar" | Existing daily planning with one column per barber | No feature changes allowed; only presentation. |
| Flous "tables with pagination" | Existing lists, wider grid | Pagination does not exist; not invented. |
| Toast top-right on mobile | Bottom, above the tab bar | Top would cover the sticky header and the demo banner. Desktop: bottom-right as specified. |
| Light `--gold` `#B89728` for text | Used for fills; gold **text** in light theme uses `#7F6212` | `#B89728` on white is ~2.6:1 contrast (fails WCAG AA). |
| Tablet 72px icon sidebar | 76px rail with icon + label under it (720–959px) | Labels must never disappear on touch devices (no hover tooltips). |
| Multi-salon switcher | Salon name chip in the top bar | No multi-salon in this admin: each salon has its own copy. |
