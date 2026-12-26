import { useNavigate } from "react-router-dom";
import {
  Briefcase,
  DollarSign,
  Calendar,
  Globe,
  Shield,
  FileText,
  Check,
  X,
  MessageSquare,
  ArrowRight,
  Eye,
  Send,
} from "lucide-react";

export default function Index() {
  const navigate = useNavigate();

  // ─── 1. HERO ──────────────────────────────────────────────────────
  const Hero = () => (
    <section className="pt-12 pb-8 text-center">
      <h1 className="text-4xl md:text-5xl font-bold tracking-tight text-foreground">
        Sovereign Deal Desk
      </h1>
      <p className="mt-4 text-lg md:text-xl text-muted-foreground max-w-2xl mx-auto">
        Your private pre-negotiation intake assistant.
      </p>
      <p className="mt-6 text-base md:text-sm text-muted-foreground">
        Stop decoding vague brand emails. See budget, exclusivity, and usage rights —
        before you negotiate.
      </p>
      <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
        <button
          onClick={() => navigate("/auth")}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <MessageSquare className="h-4 w-4" /> Get your Deal Desk
        </button>
      </div>
    </section>
  );

  // ─── 2. THE DEAL CARD (Example) ───────────────────────────────────
  const DealCard = () => (
    <section className="py-8 border-b border-border">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center gap-3 rounded-xl bg-primary/10 px-4 py-3">
          <Briefcase className="h-5 w-5 text-primary" />
          <span className="font-bold text-2xl">Nike</span>
          <span className="ml-auto text-xs uppercase text-primary bg-primary/10 rounded-full px-2 py-1">Sponsorship</span>
          <Eye className="h-4 w-4 text-muted-foreground ml-2 opacity-60" />
          <span className="ml-2 text-xs uppercase text-muted-foreground">Example</span>
        </div>

        <dl className="mt-6 space-y-4">
          <div className="flex items-baseline space-x-3">
            <DollarSign className="h-4 w-4 text-primary flex-shrink-0" />
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">BUDGET</p>
              <p className="font-medium">5k_10k</p>
            </div>
          </div>
          <div className="flex items-baseline space-x-3">
            <DollarSign className="h-4 w-4 text-primary flex-shrink-0" />
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">CURRENCY</p>
              <p className="font-medium">USD</p>
            </div>
          </div>
          <div className="flex items-baseline space-x-3">
            <Calendar className="h-4 w-4 text-primary flex-shrink-0" />
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">BUDGET CYCLE</p>
              <p className="font-medium">per_post</p>
            </div>
          </div>
          <div className="flex items-baseline space-x-3">
            <Calendar className="h-4 w-4 text-primary flex-shrink-0" />
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">TIMELINE</p>
              <p className="font-medium">asap</p>
            </div>
          </div>
          <div className="flex items-baseline space-x-3">
            <Globe className="h-4 w-4 text-primary flex-shrink-0" />
            <p className="text-primary text-xs uppercase tracking-wider">WEBSITE</p>
            <p className="font-medium line-clamp-2">
              https://brand.example
            </p>
          </div>
          <div className="flex items-baseline space-x-3">
            <Shield className="h-4 w-4 text-primary flex-shrink-0" />
            <p className="text-xs uppercase tracking-wider text-muted-foreground">EXCLUSIVITY</p>
            <p className="font-medium">non_exclusive</p>
          </div>
          <div className="flex items-baseline space-x-3">
            <FileText className="h-4 w-4 text-primary flex-shrink-0" />
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">DELIVERABLES</p>
              <p className="font-medium">3 Instagram posts + 1 story</p>
            </div>
          </div>
          <div className="flex items-baseline space-x-3">
            <FileText className="h-4 w-4 text-primary flex-shrink-0" />
            <div>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">DESCRIPTION</p>
              <p className="font-medium">Launch campaign for summer collection</p>
            </div>
          </div>
        </dl>

        <div className="mt-6 flex gap-2">
          <button
            className="flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            <MessageSquare className="h-4 w-4" /> Start Negotiation
          </button>
          <button
            className="flex items-center gap-2 rounded-md border-2 border-red-500 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100 transition-colors"
          >
            <X className="h-4 w-4" /> Reject
          </button>
          <button
            className="flex items-center gap-2 rounded-md border-2 border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10 transition-colors"
          >
            <MessageSquare className="h-4 w-4" /> Ask Talent
          </button>
        </div>
      </div>
    </section>
  );

  // ─── 3. THE PROBLEM ───────────────────────────────────────────────
  const Problem = () => (
    <section className="py-8">
      <div className="max-w-3xl mx-auto text-center">
        <h2 className="text-2xl font-semibold text-foreground mb-2">The problem</h2>
        <p>
          Brand emails hide the budget. Hide the exclusivity. Hide the usage rights.
          You waste hours decoding them before you even know if it's worth your time.
        </p>
      </div>
    </section>
  );

  // ─── 4. HOW IT WORKS ──────────────────────────────────────────────
  const HowItWorks = () => (
    <section className="py-8 border-b border-border">
      <div className="max-w-3xl mx-auto">
        <h2 className="text-2xl font-semibold text-foreground mb-6">How it works</h2>
        <ol className="list-decimal list-inside space-y-4 text-sm text-muted-foreground">
          <li>
            Brand fills the brief — budget, exclusivity, usage rights — through a clean intake link.
          </li>
          <li>
            Deal Card appears — one structured card. No back-and-forth.
          </li>
          <li>
            You decide — Start Negotiation. Reject. Ask Talent. One click.
          </li>
        </ol>
      </div>
    </section>
  );

  // ─── 5. FOR BRANDS ────────────────────────────────────────────────
  const ForBrands = () => (
    <section className="py-8">
      <div className="max-w-3xl mx-auto space-y-4">
        <h2 className="text-2xl font-semibold text-foreground mb-3">What the brand sees</h2>
        <div className="space-y-2 text-sm text-muted-foreground">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-primary" /> Seen — the talent opened it
          </div>
          <div className="flex items-center gap-2">
            <Send className="h-4 w-4 text-primary" /> Sent — delivered to the talent's inbox
          </div>
          <div className="flex items-center gap-2">
            <Check className="h-4 w-4 text-green-500" /> Accepted — the talent said yes
          </div>
          <div className="flex items-center gap-2">
            <X className="h-4 w-4 text-red-500" /> Rejected — the talent said no
          </div>
        </div>
        <p className="mt-4 line-clamp-2">
          No black box. No spam folder. Your offer lands straight in the talent's inbox —
          never lost.
        </p>
      </div>
    </section>
  );

  // ─── 6. ONE DESK. EVERY TALENT ────────────────────────────────────
  const OneDesk = () => (
    <section className="py-8">
      <div className="max-w-3xl mx-auto">
        <h2 className="text-2xl font-semibold text-foreground mb-6">One desk. Every talent.</h2>
        <div className="flex gap-2 overflow-x-auto justify-center">
          <div className="relative rounded-full bg-background/50 p-2 flex items-center justify-center">
            <span className="text-xs font-medium text-muted-foreground">Joy Ogu</span>
          </div>
          <div className="relative rounded-full bg-background/50 p-2 flex items-center justify-center">
            <span className="text-xs font-medium text-muted-foreground">Destinee R.</span>
          </div>
          <div className="relative rounded-full bg-background/50 p-2 flex items-center justify-center">
            <span className="text-xs font-medium text-muted-foreground">Mohamed Brik</span>
          </div>
          <div className="relative rounded-full bg-background/50 p-2 flex items-center justify-center">
            <span className="text-xs font-medium text-muted-foreground">Alvin Wayne</span>
          </div>
          <div className="relative rounded-full bg-background/50 p-2 flex items-center justify-center">
            <span className="text-xs font-medium text-muted-foreground">+ more</span>
          </div>
        </div>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Manage every talent from one desk.
        </p>
      </div>
    </section>
  );

  // ─── 7. FINAL CTA ──────────────────────────────────────────────────
  const FinalCta = () => (
    <section className="py-8 border-t border-border">
      <div className="max-w-3xl mx-auto text-center">
        <button
          onClick={() => navigate("/auth")}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <MessageSquare className="h-4 w-4" /> Get your Deal Desk
        </button>
        <p className="mt-4 text-sm text-muted-foreground">
          <a href="/sovereign-deal-desk-guide.html" className="text-primary hover:underline">Read the full guide</a> · Sovereign Deal Desk — private, encrypted, zero tracking.
        </p>
      </div>
    </section>
  );

  return (
    <div className="min-h-screen bg-background">
      <Hero />
      <DealCard />
      <Problem />
      <HowItWorks />
      <ForBrands />
      <OneDesk />
      <FinalCta />
    </div>
  );
}
