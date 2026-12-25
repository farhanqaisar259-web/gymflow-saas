import { useEffect, useMemo, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import { defaultAppearance } from "../../appearance/appearance.js";
import { useAppearance } from "../../appearance/AppearanceContext.js";
import { resetAppearance, saveAppearance } from "../../appearance/appearance.api.js";
import Button from "../../components/ui/Button.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";

const presets = {
  current: { name: "GymFlow Original", note: "The current clean blue design.", values: defaultAppearance },
  midnight: { name: "Midnight Studio", note: "Dark surfaces with electric blue and green accents.", values: {
    ...defaultAppearance, primary: "#38bdf8", accent: "#4ade80", background: "#07111f", surface: "#101c2d",
    text: "#eef7ff", muted: "#a6b6ca", border: "#29405a", success: "#4ade80", danger: "#fb7185",
    surfaceStyle: "glass", radius: 16, shadow: "floating", sidebarStyle: "match", glow: "subtle", motion: "expressive",
  } },
  emerald: { name: "Emerald Executive", note: "Professional neutral surfaces with a gym-green accent.", values: {
    ...defaultAppearance, primary: "#047857", accent: "#2563eb", background: "#f2f7f5", surface: "#ffffff",
    text: "#17251f", muted: "#617069", border: "#d6e3dd", radius: 12, shadow: "soft", sidebarStyle: "classic",
  } },
  frost: { name: "Frosted Workspace", note: "Airy glass panels while preserving GymFlow blue.", values: {
    ...defaultAppearance, background: "#edf4ff", surface: "#ffffff", surfaceStyle: "glass", radius: 18,
    shadow: "floating", glow: "subtle", pageWidth: "full",
  } },
};
const colors = [
  ["primary", "Primary action"], ["accent", "Accent"], ["background", "Page background"],
  ["surface", "Cards and surfaces"], ["text", "Main text"], ["muted", "Secondary text"],
  ["border", "Borders"], ["success", "Success"], ["danger", "Danger"],
];
const selectOptions = {
  surfaceStyle: [["solid", "Solid cards"], ["glass", "Glass cards"]],
  density: [["compact", "Compact"], ["comfortable", "Comfortable"], ["spacious", "Spacious"]],
  motion: [["reduced", "Reduced"], ["standard", "Standard"], ["expressive", "Expressive"]],
  shadow: [["none", "None"], ["soft", "Soft"], ["floating", "Floating"]],
  sidebarStyle: [["classic", "Classic dark"], ["match", "Match surfaces"], ["accent", "Use primary color"]],
  pageWidth: [["focused", "Focused"], ["wide", "Wide"], ["full", "Full width"]],
  glow: [["none", "None"], ["subtle", "Subtle"], ["strong", "Strong"]],
};
const labels = { surfaceStyle: "Card finish", density: "Interface density", motion: "Motion", shadow: "Card shadow", sidebarStyle: "Sidebar", pageWidth: "Content width", glow: "Accent glow" };
function luminance(hex) { const values = [1,3,5].map(i => { const n=Number.parseInt(hex.slice(i,i+2),16)/255; return n<=.03928?n/12.92:((n+.055)/1.055)**2.4; }); return .2126*values[0]+.7152*values[1]+.0722*values[2]; }
function contrast(a,b) { const [high,low]=[luminance(a),luminance(b)].sort((x,y)=>y-x); return (high+.05)/(low+.05); }

export default function AppearanceSettingsPage() {
  const { activeOrganizationId } = useAuth(); const { settings, apply } = useAppearance(); const { notify } = useToast();
  const [draft, setDraft] = useState(settings); const [saving, setSaving] = useState(false);
  useEffect(() => {
    // Settings can finish loading after this routed page mounts.
    // oxlint-disable-next-line react/set-state-in-effect
    setDraft(settings);
  }, [settings]);
  const ratio = useMemo(() => contrast(draft.text, draft.surface), [draft.text, draft.surface]);
  const update = (key, value) => { const next = { ...draft, [key]: value }; setDraft(next); apply(next); };
  const save = async () => { setSaving(true); try { const response = await saveAppearance(activeOrganizationId, draft); apply(response.data.settings); notify("Organization appearance saved."); } catch (error) { notify(error.message, "error"); } finally { setSaving(false); } };
  const reset = async () => { setSaving(true); try { const response = await resetAppearance(activeOrganizationId); apply(response.data.settings); notify("GymFlow original appearance restored."); } catch (error) { notify(error.message, "error"); } finally { setSaving(false); } };
  return <div className="stack appearance-settings">
    <PageHeader eyebrow="Manager settings" title="Appearance studio" description="Shape the organization workspace with safe design controls. Changes preview instantly and apply to every staff account after saving." actions={<div className="button-row"><Button variant="secondary" disabled={saving} onClick={reset}>Restore original</Button><Button disabled={saving} onClick={save}>{saving ? "Saving…" : "Save for organization"}</Button></div>} />
    <section className="panel appearance-section"><div className="appearance-section__heading"><div><span>01</span><h2>Choose a direction</h2><p>Start with a curated design, then fine-tune every setting below.</p></div></div><div className="appearance-presets">{Object.entries(presets).map(([key,preset])=><button type="button" key={key} onClick={()=>{setDraft(preset.values);apply(preset.values);}}><span className={`appearance-preset appearance-preset--${key}`}><i/><i/><i/></span><strong>{preset.name}</strong><small>{preset.note}</small></button>)}</div></section>
    <div className="appearance-grid"><section className="panel appearance-section"><div className="appearance-section__heading"><div><span>02</span><h2>Brand colors</h2><p>Current colors stay unchanged until you save.</p></div></div><div className="appearance-colors">{colors.map(([key,label])=><label key={key}><span>{label}</span><div><input type="color" value={draft[key]} onChange={event=>update(key,event.target.value)}/><input className="control" maxLength="7" pattern="#[0-9A-Fa-f]{6}" value={draft[key]} onChange={event=>/^#[0-9a-f]{6}$/i.test(event.target.value)&&update(key,event.target.value)}/></div></label>)}</div><p className={ratio>=4.5?"appearance-contrast appearance-contrast--good":"appearance-contrast"}>Text/card contrast: {ratio.toFixed(2)}:1 · {ratio>=4.5?"Readable AA contrast":"Increase contrast for readability"}</p></section>
      <section className="panel appearance-section"><div className="appearance-section__heading"><div><span>03</span><h2>Layout & feel</h2><p>Control spacing, surfaces, movement and emphasis.</p></div></div><div className="appearance-controls">{Object.entries(selectOptions).map(([key,options])=><label key={key}>{labels[key]}<select className="control" value={draft[key]} onChange={event=>update(key,event.target.value)}>{options.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>)}<label>Corner roundness <span>{draft.radius}px</span><input type="range" min="4" max="24" value={draft.radius} onChange={event=>update("radius",Number(event.target.value))}/></label><label>Text size <span>{Math.round(draft.fontScale*100)}%</span><input type="range" min="0.9" max="1.15" step="0.05" value={draft.fontScale} onChange={event=>update("fontScale",Number(event.target.value))}/></label></div></section></div>
    <section className="appearance-preview" aria-label="Appearance preview"><div><span className="eyebrow">Live preview</span><h2>Your organization workspace</h2><p>Cards, controls, typography, spacing and highlights update as you make selections.</p><div className="button-row"><button className="button button--primary" type="button">Primary action</button><button className="button button--secondary" type="button">Secondary action</button></div></div><div className="appearance-preview__metrics"><article><small>Active members</small><strong>248</strong><span>+12 this month</span></article><article><small>Today’s check-ins</small><strong>67</strong><span>On track</span></article></div></section>
  </div>;
}
