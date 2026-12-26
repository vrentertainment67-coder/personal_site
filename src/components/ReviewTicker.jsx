import React, { useState, useEffect } from "react";
import { createClient } from "@supabase/supabase-js";

// ============================================================
// DJ VIC — testimonials marquee. ONE honest, full-bleed row that
// scrolls left → right, pauses on hover, honours reduced-motion.
//
// It merges two sources and tags each card so nothing is misrepresented:
//   • Google reviews  → verbatim from the Google Business Profile, passed
//                        in via `googleReviews`. Each card carries the
//                        Google "G" mark + a "Google" chip.
//   • Client feedback → privately-collected, read from Supabase
//                        (/admin → Reviews). NO Google branding — a plain
//                        "Client" chip instead, because these aren't on Google.
//
// Everything is de-duped by author across BOTH sources (a Google review
// wins over a private one with the same name) so a name never repeats and
// volume never looks padded. The "Read all on Google" link only shows when
// there is at least one real Google review present.
//
// Self-contained styles (Astro scopes page CSS away from islands).
// ============================================================
const SUPABASE_URL = import.meta.env?.PUBLIC_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = import.meta.env?.PUBLIC_SUPABASE_ANON_KEY || "";
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Seed so the private half is never empty if Supabase is unreachable.
const CLIENTS_FALLBACK = [
  { quote: "VIC made our wedding night truly unforgettable. The transitions were seamless, the energy never dropped, and the audio-visual element left our guests speechless.", author: "Kruthi Singar", role: "Wedding · Bangalore", rating: 5 },
  { quote: "No one left the dancefloor while Vic was playing! The perfect blend of English and Bollywood for our entire wedding — spot on.", author: "Aryaman", role: "Groom · Bangalore", rating: 5 },
  { quote: "Working with Vic on multiple weddings has been seamless every time. Professional, well-prepared, and he genuinely elevates the experience.", author: "Manish Fitkariwala", role: "Wedding Planner · Catapultt", rating: 5 },
];

// Keep the first testimonial per author so a repeated name never looks like
// padded volume. Google-sourced items are added first, so they win ties.
function dedupeByAuthor(list) {
  const seen = new Set();
  return list.filter((t) => {
    const key = (t.author || "").trim().toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// Google "G" mark (inline so there's no asset dependency).
function GoogleG({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z" />
      <path fill="#34A853" d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z" />
      <path fill="#FBBC05" d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34C2.85 17.09 2 20.45 2 24s.85 6.91 2.34 9.88l7.35-5.7z" />
      <path fill="#EA4335" d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z" />
    </svg>
  );
}

export default function ReviewTicker({
  googleReviews = null,
  googleUrl = "https://www.google.com/maps/search/?api=1&query=DJ+VIC+Bangalore",
  category = null,
}) {
  // Google reviews are passed in (verbatim). Tag them so the card shows the G mark.
  const google = (Array.isArray(googleReviews) ? googleReviews : []).map((t) => ({
    ...t, source: "google",
  }));

  // Private feedback: seed with the fallback, then load + merge from Supabase.
  const seedClients = CLIENTS_FALLBACK.map((t) => ({ ...t, source: "client" }));
  const [items, setItems] = useState(dedupeByAuthor([...google, ...seedClients]));

  useEffect(() => {
    const args = category ? { p_category: category } : {};
    supabase.rpc("public_reviews", args)
      .then(({ data }) => {
        if (Array.isArray(data) && data.length) {
          const clients = data.map((t) => ({
            quote: t.quote,
            author: t.author,
            role: t.role || "",
            rating: t.rating || 5,
            source: "client",
          }));
          // Google first so a name on Google wins over a private duplicate.
          setItems(dedupeByAuthor([...google, ...clients]));
        }
      })
      .catch(() => { /* keep the seed on any error */ });
  }, []); // eslint-disable-line

  if (!items.length) return null;

  const hasGoogle = items.some((t) => t.source === "google");

  // Duplicate the list so the marquee loops seamlessly. Speed scales with
  // the number of cards so it always feels the same regardless of count.
  const loop = [...items, ...items];
  const duration = Math.max(28, items.length * 7); // seconds

  return (
    <div className="rtk">
      <style>{styles}</style>

      <div className="rtk-top">
        <span className="rtk-badge">
          <span className="rtk-stars" aria-hidden="true">★★★★★</span>
          <span className="rtk-badge-label">What people say</span>
        </span>
        {hasGoogle && (
          <a className="rtk-cta" href={googleUrl} target="_blank" rel="noopener noreferrer">
            <GoogleG size={15} /> Read reviews on Google <span aria-hidden="true">→</span>
          </a>
        )}
      </div>

      <div className="rtk-mask">
        <div className="rtk-track" style={{ "--rtk-dur": `${duration}s` }}>
          {loop.map((t, i) => {
            const isGoogle = t.source === "google";
            return (
              <figure className="rtk-card" key={i} aria-hidden={i >= items.length ? "true" : undefined}>
                <div className="rtk-card-head">
                  <span className="rtk-card-stars" aria-label={`${t.rating || 5} out of 5`}>
                    {"★".repeat(Math.min(5, Math.max(1, t.rating || 5)))}
                  </span>
                  <span className={`rtk-chip ${isGoogle ? "is-google" : "is-client"}`}>
                    {isGoogle ? (<><GoogleG size={12} /> Google</>) : "Client"}
                  </span>
                </div>
                <blockquote className="rtk-quote">{t.quote}</blockquote>
                <figcaption className="rtk-attr">
                  <strong>{t.author}</strong>
                  {t.role && <span>{t.role}</span>}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const styles = `
.rtk{ --gold:#c9a84c; margin-top:2.25rem; }

.rtk-top{
  display:flex; align-items:center; justify-content:space-between;
  flex-wrap:wrap; gap:.75rem 1rem; margin-bottom:1.5rem;
}
.rtk-badge{ display:inline-flex; align-items:center; gap:.55rem; }
.rtk-stars{ color:var(--gold); font-size:.85rem; letter-spacing:2px; }
.rtk-badge-label{
  font-family:'DM Sans',sans-serif; font-size:.8rem; letter-spacing:.04em;
  color:rgba(255,255,255,0.6); text-transform:uppercase;
}
.rtk-cta{
  display:inline-flex; align-items:center; gap:.4rem;
  font-family:'DM Sans',sans-serif; font-size:.82rem; letter-spacing:.03em;
  color:var(--gold); text-decoration:none; white-space:nowrap;
  border-bottom:1px solid rgba(201,168,76,0.35); padding-bottom:1px;
  transition:border-color .25s, opacity .25s;
}
.rtk-cta svg{ display:block; }
.rtk-cta:hover{ border-color:var(--gold); opacity:.85; }

/* Full-bleed marquee: break out of the max-width container to the viewport. */
.rtk-mask{
  width:100vw; margin-left:calc(50% - 50vw);
  overflow:hidden;
  -webkit-mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);
          mask-image:linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent);
}
.rtk-track{
  display:flex; gap:1.25rem; width:max-content; padding:.5rem 1.25rem;
  animation:rtk-scroll var(--rtk-dur,40s) linear infinite;
  will-change:transform;
}
/* Scroll LEFT → RIGHT: track slides from -50% back to 0, so cards drift right. */
@keyframes rtk-scroll{
  from{ transform:translateX(-50%); }
  to{   transform:translateX(0); }
}
.rtk-mask:hover .rtk-track{ animation-play-state:paused; }

.rtk-card{
  flex:0 0 340px; width:340px; box-sizing:border-box;
  background:#0e0e0e; border:1px solid #1e1e1e; border-radius:2px;
  padding:1.6rem 1.5rem; margin:0;
  display:flex; flex-direction:column; gap:.9rem;
  transition:border-color .25s, transform .25s;
}
.rtk-card:hover{ border-color:rgba(201,168,76,0.35); transform:translateY(-3px); }
.rtk-card-head{ display:flex; align-items:center; justify-content:space-between; }
.rtk-card-stars{ color:var(--gold); font-size:.8rem; letter-spacing:3px; }

/* Source chip: Google (with mark) vs plain Client — keeps the two honest. */
.rtk-chip{
  display:inline-flex; align-items:center; gap:.3rem;
  font-family:'DM Sans',sans-serif; font-size:.62rem; letter-spacing:.08em;
  text-transform:uppercase; padding:.22rem .5rem; border-radius:999px;
}
.rtk-chip svg{ display:block; }
.rtk-chip.is-google{ color:rgba(255,255,255,0.75); background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); }
.rtk-chip.is-client{ color:rgba(255,255,255,0.4); border:1px solid rgba(255,255,255,0.1); }

.rtk-quote{
  font-family:'DM Sans',sans-serif; font-size:14px; color:rgba(255,255,255,0.8);
  line-height:1.7; margin:0; flex:1;
  display:-webkit-box; -webkit-line-clamp:5; -webkit-box-orient:vertical; overflow:hidden;
}
.rtk-attr{ border-top:1px solid #1e1e1e; padding-top:.85rem; display:flex; flex-direction:column; gap:.15rem; }
.rtk-attr strong{
  font-family:'Bebas Neue',sans-serif; font-size:.92rem; letter-spacing:.08em;
  text-transform:uppercase; color:#fff;
}
.rtk-attr span{ font-size:.78rem; color:rgba(255,255,255,0.45); }

@media(max-width:600px){
  .rtk-card{ flex-basis:280px; width:280px; padding:1.4rem 1.3rem; }
}

/* Respect reduced-motion: stop the auto-scroll, let people swipe through. */
@media(prefers-reduced-motion:reduce){
  .rtk-mask{ overflow-x:auto; -webkit-overflow-scrolling:touch; }
  .rtk-track{ animation:none; }
}
`;
