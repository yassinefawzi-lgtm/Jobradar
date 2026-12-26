import path from "node:path";
import { Document, Font, Image, Link, Page, Rect, renderToBuffer, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import type { Facts } from "../profile/facts";
import { cleanTitle, type Pack } from "./pack";

/**
 * PDF du CV (une page A4) et de la lettre, dans la direction artistique « Pixel & grain » de yassinefawzi.fr.
 * Modèle : maquette « CV Yassine Fawzi – Pixel & grain » du 25/11/2026 (794 × 1123 px, d'où px()).
 */

const asset = (name: string) => path.join(process.cwd(), "profile", "cv", name);
Font.register({ family: "Titre", src: asset("bricolage-42-700.ttf") });
Font.register({ family: "Intertitre", src: asset("bricolage-14-700.ttf") });
Font.register({ family: "Texte", fonts: [{ src: asset("hanken-400.ttf") }, { src: asset("hanken-600.ttf"), fontWeight: 600 }] });
Font.register({ family: "Mono", src: asset("geist-mono-400.ttf") });
Font.register({ family: "Pixel", src: asset("silkscreen-400.ttf") });
// Pas de césure : les mots coupés gênent la lecture automatique des CV.
Font.registerHyphenationCallback((word) => [word]);

const C = { paper: "#efedea", ink: "#1f1e1d", ink2: "#2b2a28", muted: "#5f5a56", line: "#cbc6bf", mauve: "#864a5c", onInk: "#ece9e5", mauveLight: "#d6a0ae" };
const px = (n: number) => n * 0.75;

/** Styles à une densité donnée : le corps se resserre légèrement quand le contenu dépasse une page. */
const styles = (k: number) => {
  const d = (n: number) => px(n) * k;
  return StyleSheet.create({
    page: { backgroundColor: C.paper, color: C.ink, fontFamily: "Texte", fontSize: d(12.5), paddingBottom: px(56) },
    header: { flexDirection: "row", gap: px(20), paddingTop: px(36), paddingHorizontal: px(44) },
    photo: { width: px(92), height: px(92), borderWidth: 0.75, borderColor: C.ink, borderRadius: px(4), objectFit: "cover" },
    name: { fontFamily: "Titre", fontSize: px(42), letterSpacing: px(-1.05), lineHeight: 1 },
    title: { fontSize: px(16), fontWeight: 600, lineHeight: 1.25 },
    eyebrow: { flexDirection: "row", alignItems: "center", gap: px(8) },
    square: { width: px(7), height: px(7), backgroundColor: C.mauve },
    pixel: { fontFamily: "Pixel", fontSize: px(10), letterSpacing: px(0.4), color: C.mauve, textTransform: "uppercase", lineHeight: 1.2 },
    intro: { marginTop: px(14), marginHorizontal: px(44), maxWidth: px(640), fontSize: px(13), lineHeight: 1.5, color: C.ink2 },
    figures: { flexDirection: "row", marginTop: px(14), marginHorizontal: px(44), borderTopWidth: 0.75, borderTopColor: C.ink, borderBottomWidth: 0.75, borderBottomColor: C.line },
    figure: { flex: 1, paddingVertical: px(10), paddingHorizontal: px(14), gap: px(4), borderLeftWidth: 0.75, borderLeftColor: C.line },
    figureValue: { fontFamily: "Pixel", fontSize: px(22), lineHeight: 1 },
    figureLabel: { fontSize: px(11), lineHeight: 1.35, color: C.muted },
    body: { flexGrow: 1, flexDirection: "row", gap: px(24), paddingTop: d(18), paddingHorizontal: px(44) },
    main: { flex: 1, gap: d(16) },
    section: { gap: d(8) },
    item: { gap: d(3) },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: px(12) },
    itemTitle: { flex: 1, fontFamily: "Intertitre", fontSize: d(14), letterSpacing: px(-0.14), lineHeight: 1.25 },
    date: { fontFamily: "Mono", fontSize: d(10.5), color: C.muted },
    para: { fontSize: d(12.5), lineHeight: 1.42, color: C.ink2 },
    tags: { fontFamily: "Mono", fontSize: d(10.5), lineHeight: 1.35, color: C.mauve },
    aside: { width: px(200), gap: d(16), borderLeftWidth: 0.75, borderLeftColor: C.line, paddingLeft: px(18) },
    contact: { fontFamily: "Mono", fontSize: px(9.8), lineHeight: 1.5, color: C.ink, textDecoration: "none" },
    key: { fontSize: d(11), fontWeight: 600, lineHeight: 1.35 },
    value: { fontSize: d(12), lineHeight: 1.45, color: C.ink2 },
    footer: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: C.ink, paddingVertical: px(12), paddingHorizontal: px(44) },
    footerLink: { fontFamily: "Mono", fontSize: px(11), color: C.onInk, textDecoration: "none" },
    letter: { paddingHorizontal: px(80), paddingTop: px(30), fontSize: px(14), lineHeight: 1.5, color: C.ink2 },
    letterPara: { marginBottom: px(12) },
  });
};
type Styles = ReturnType<typeof styles>;

function Eyebrow({ st, children, light, rule }: { st: Styles; children: string; light?: boolean; rule?: boolean }) {
  const color = light ? C.mauveLight : C.mauve;
  return (
    <View style={st.eyebrow}>
      <View style={[st.square, { backgroundColor: color }]} />
      <Text style={[st.pixel, { color }]}>{children}</Text>
      {rule && <View style={{ flex: 1, height: 0.75, backgroundColor: C.line }} />}
    </View>
  );
}

/** Monogramme « yf. » du site, en grille 16 × 16. */
const MONOGRAM = [[2, 4], [6, 4], [2, 5], [6, 5], [3, 6], [5, 6], [4, 7], [4, 8], [4, 9], [4, 10], [8, 4], [9, 4], [10, 4], [11, 4], [12, 4], [8, 5], [8, 6], [8, 7], [9, 7], [10, 7], [11, 7], [8, 8], [8, 9], [8, 10]];
function Monogram() {
  return (
    <Svg viewBox="0 0 16 16" width={px(44)} height={px(44)}>
      <Rect x={0} y={0} width={16} height={16} rx={3} fill={C.ink} />
      {MONOGRAM.map(([x, y]) => (
        <Rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill="#e7e4e0" />
      ))}
      <Rect x={14} y={10} width={1} height={1} fill="#c98c9d" />
    </Svg>
  );
}

function Header({ st, facts, eyebrow, children }: { st: Styles; facts: Facts; eyebrow: string; children: React.ReactNode }) {
  return (
    <View style={st.header}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- composant PDF, sans attribut alt */}
      <Image src={asset("portrait.jpg")} style={st.photo} />
      <View style={{ flex: 1, gap: px(6), paddingTop: px(2) }}>
        <Eyebrow st={st}>{eyebrow}</Eyebrow>
        <Text style={st.name}>{facts.identite.nom}</Text>
        {children}
      </View>
      <Monogram />
    </View>
  );
}

function Footer({ st, facts }: { st: Styles; facts: Facts }) {
  const site = facts.identite.site;
  return (
    <View style={st.footer} fixed>
      <Eyebrow st={st} light>
        Études de cas et démos
      </Eyebrow>
      {site ? (
        <Link src={`https://${site}/projets`} style={st.footerLink}>
          {site}/projets
        </Link>
      ) : null}
    </View>
  );
}

function contacts(f: Facts): { text: string; href: string }[] {
  const i = f.identite;
  return [
    i.telephone && { text: i.telephone, href: `tel:${i.telephone.replace(/\s/g, "").replace(/^0/, "+33")}` },
    { text: i.email_candidature, href: `mailto:${i.email_candidature}` },
    ...[i.site, i.linkedin, i.github].map((u) => u && { text: u, href: `https://${u}` }),
  ].filter((c): c is { text: string; href: string } => !!c);
}

const city = (f: Facts) => f.identite.localisation.replace(/\s*\(.*\)/, "");
/** Le montant et son symbole restent sur la même ligne. */
const nb = (t: string) => t.replace(/(\d) (?=[€%]|\d{3}\b)/g, "$1\u00a0");
const sentence = (t: string) => nb(/[.!?…]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function CvDocument({ pack, facts, density = 1, year }: { pack: Pack; facts: Facts; density?: number; year: number }) {
  const st = styles(density);
  const id = facts.identite;
  const title = cleanTitle(pack.cv.title.text);
  const speciality = pack.variant === "growth" ? id.specialites?.growth : id.specialites?.autres;
  const skills = pack.cv.skills.map((label) => ({ label, tools: facts.competences.find((c) => c.nom === label)?.outils ?? [] }));
  const bare = skills.filter((s) => !s.tools.length).map((s) => s.label);

  const experiences = (
    <View key="exp" style={st.section}>
      <Eyebrow st={st} rule>
        Expériences
      </Eyebrow>
      {pack.cv.experiences.map((e) => {
        const src = facts.experiences.find((x) => x.id === e.factId);
        if (!src) return null;
        return (
          <View key={e.factId} style={st.item} wrap={false}>
            <View style={st.row}>
              <Text style={st.itemTitle}>{[src.poste, src.entreprise].filter(Boolean).join(" · ")}</Text>
              <Text style={st.date}>{src.periode.replace(/\s*-\s*/, " – ").replace("aujourd'hui", "auj.")}</Text>
            </View>
            {e.bullets.length > 0 && <Text style={st.para}>{e.bullets.map((b) => sentence(b.text)).join(" ")}</Text>}
            {src.clients && <Text style={st.tags}>Clients : {src.clients}</Text>}
          </View>
        );
      })}
    </View>
  );
  const projects = pack.cv.projects.length > 0 && (
    <View key="proj" style={st.section}>
      <Eyebrow st={st} rule>
        {pack.variant === "growth" ? "Projets IA & automatisation" : "Réalisations"}
      </Eyebrow>
      {pack.cv.projects.map((p, i) => {
        const src = facts.projets_personnels.find((x) => p.sources.includes(x.id));
        return (
          <View key={i} style={st.item} wrap={false}>
            {src?.titre && (
              <View style={st.row}>
                <Text style={st.itemTitle}>{src.titre}</Text>
                {src.periode && <Text style={st.date}>{src.periode}</Text>}
              </View>
            )}
            <Text style={st.para}>{sentence(p.text)}</Text>
          </View>
        );
      })}
    </View>
  );

  return (
    <Document title={`CV ${id.nom}`} author={id.nom} language="fr">
      <Page size="A4" style={st.page}>
        <Header st={st} facts={facts} eyebrow={`CV · ${city(facts)} · ${year}`}>
          <Text style={st.title}>
            {title}
            {speciality && title.length + speciality.length <= 62 ? <Text style={{ color: C.mauve }}> — {speciality}</Text> : null}
          </Text>
        </Header>

        {pack.cv.summary.length > 0 && <Text style={st.intro}>{nb(pack.cv.summary.map((s) => s.text).join(" "))}</Text>}

        {facts.chiffres.length > 0 && (
          <View style={st.figures}>
            {facts.chiffres.map((c, i) => (
              <View key={c.valeur} style={[st.figure, i === 0 ? { paddingLeft: 0, borderLeftWidth: 0 } : {}]}>
                <Text style={st.figureValue}>{c.valeur}</Text>
                <Text style={st.figureLabel}>{c.legende}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={st.body}>
          <View style={st.main}>{pack.variant === "growth" ? [experiences, projects] : [projects, experiences]}</View>
          <View style={st.aside}>
            <View style={st.section}>
              <Eyebrow st={st}>Contact</Eyebrow>
              <View style={{ gap: px(3) }}>
                {[id.localisation, id.mobilite].filter(Boolean).map((t) => (
                  <Text key={t} style={st.contact}>
                    {t}
                  </Text>
                ))}
                {contacts(facts).map((c) => (
                  <Link key={c.href} src={c.href} style={st.contact}>
                    {c.text}
                  </Link>
                ))}
              </View>
            </View>
            <View style={st.section}>
              <Eyebrow st={st}>Compétences</Eyebrow>
              {skills
                .filter((s) => s.tools.length)
                .map((s) => (
                  <View key={s.label} style={st.item}>
                    <Text style={st.key}>{s.label}</Text>
                    <Text style={st.value}>{capital(s.tools.join(", "))}</Text>
                  </View>
                ))}
              {bare.length > 0 && (
                <View style={st.item}>
                  <Text style={st.key}>Et aussi</Text>
                  <Text style={st.value}>{bare.join(", ")}</Text>
                </View>
              )}
            </View>
            <View style={st.section}>
              <Eyebrow st={st}>Formation</Eyebrow>
              {facts.formation
                .filter((f) => f.statut === "valide")
                .map((f) => (
                  <View key={f.id} style={st.item}>
                    <Text style={st.key}>{f.niveau ? `${f.intitule} (${f.niveau})` : f.intitule}</Text>
                    <Text style={st.value}>
                      {f.ecole} · {f.periode.replace("-", "–")}
                    </Text>
                  </View>
                ))}
            </View>
            <View style={st.section}>
              <Eyebrow st={st}>Langues & plus</Eyebrow>
              {id.langues
                .filter((l) => l.statut === "valide")
                .map((l) => (
                  <Text key={l.langue} style={st.value}>
                    {l.langue} : {l.niveau}
                  </Text>
                ))}
              {id.interets.length > 0 && <Text style={st.value}>{capital(id.interets.join(" · "))}</Text>}
            </View>
          </View>
        </View>
        <Footer st={st} facts={facts} />
      </Page>
    </Document>
  );
}

interface LetterProps {
  pack: Pack;
  facts: Facts;
  company: string | null;
  jobTitle: string;
  date: Date;
  freelance?: boolean;
}

export function LetterDocument({ pack, facts, company, jobTitle, date, freelance }: LetterProps) {
  const st = styles(1);
  const id = facts.identite;
  const when = date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
  return (
    <Document title={`Lettre ${id.nom}`} author={id.nom} language="fr">
      <Page size="A4" style={st.page}>
        <Header st={st} facts={facts} eyebrow={freelance ? "Proposition" : "Candidature"}>
          <Text style={[st.contact, { color: C.muted }]}>{[id.telephone, id.email_candidature, id.site].filter(Boolean).join("  ·  ")}</Text>
        </Header>
        <View style={{ marginTop: px(20), marginHorizontal: px(44), height: 0.75, backgroundColor: C.ink }} />
        <View style={st.letter}>
          <View style={[st.row, { marginBottom: px(24) }]}>
            <Text style={{ flex: 1, fontWeight: 600, color: C.ink }}>{company ?? ""}</Text>
            <Text style={st.date}>{when}</Text>
          </View>
          <View style={{ marginBottom: px(18) }}>
            <Text style={[st.itemTitle, { flex: 0, fontSize: px(16) }]}>
              Objet : {freelance ? "proposition pour la mission" : "candidature au poste de"} {cleanTitle(jobTitle)}
            </Text>
          </View>
          <Text style={st.letterPara}>Madame, Monsieur,</Text>
          {pack.letter.paragraphs.map((p, i) => (
            <Text key={i} style={st.letterPara}>
              {nb(p.map((s) => s.text).join(" "))}
            </Text>
          ))}
          <Text style={st.letterPara}>Je vous prie d&apos;agréer, Madame, Monsieur, mes salutations distinguées.</Text>
          <Text style={{ fontWeight: 600, color: C.ink }}>{id.nom}</Text>
        </View>
        <Footer st={st} facts={facts} />
      </Page>
    </Document>
  );
}

export function pageCount(pdf: Buffer): number {
  return (pdf.toString("latin1").match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
}

/** Rend le CV en resserrant le corps jusqu'à ce qu'il tienne sur une page. */
export async function renderCv(pack: Pack, facts: Facts, date = new Date()): Promise<Buffer> {
  let pdf: Buffer | null = null;
  for (const density of [1.06, 1, 0.95, 0.9, 0.85, 0.8]) {
    pdf = await renderToBuffer(<CvDocument pack={pack} facts={facts} density={density} year={date.getFullYear()} />);
    if (pageCount(pdf) === 1) break;
  }
  return pdf!;
}

export async function renderLetter(pack: Pack, facts: Facts, company: string | null, jobTitle: string, date = new Date(), freelance = false): Promise<Buffer> {
  return renderToBuffer(<LetterDocument pack={pack} facts={facts} company={company} jobTitle={jobTitle} date={date} freelance={freelance} />);
}

export function pdfFileName(kind: "CV" | "Lettre", company: string | null): string {
  const safe = (company ?? "Candidature").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
  return `${kind}_Yassine_Fawzi_${safe || "Candidature"}.pdf`;
}
