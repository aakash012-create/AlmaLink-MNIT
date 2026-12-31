import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RedirectIfAuthenticated } from "@/components/RedirectIfAuthenticated";

export default function LandingPage() {
  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <RedirectIfAuthenticated />
      <header className="topbar">
        <Link href="/" className="brand-link">
          <img src="/almalink-logo-120.png" alt="AlmaLink MNIT" className="brand-icon" />
          <span>AlmaLink MNIT</span>
        </Link>
        <div className="topbar-actions">
          <Link href="/login" className="btn btn-sm">Sign In</Link>
          <Link href="/register" className="btn btn-primary btn-sm">Join Network</Link>
        </div>
      </header>

      <section className="landing-hero" style={{ flex: 1, minHeight: "calc(100vh - 64px)" }}>
        <img
          src="/assets/02-responsive-web/01-web-landing-hero-1440x900.svg"
          alt="AlmaLink MNIT Jaipur panorama featuring Hawa Mahal, Hostels, Prabha Bhawan, Main Gate, VLTC, and Sports Grounds"
          className="panorama"
        />
        <div className="inner">
          <span className="pill">Independent Student-Built Network · Jaipur, Rajasthan</span>
          <h1>One Campus. One Network.</h1>
          <p className="lead">
            <strong>AlmaLink MNIT</strong> connects current students, postgraduate scholars, and verified alumni of MNIT Jaipur.
          </p>
          <div className="row" style={{ justifyContent: "center", flexWrap: "wrap" }}>
            <Link href="/register" className="btn btn-primary">
              Create Account <ArrowRight size={16} />
            </Link>
            <Link href="/login" className="btn">Sign In</Link>
          </div>
          <p className="muted" style={{ marginTop: 14, fontWeight: 600, letterSpacing: "0.08em" }}>
            CONNECT • LEARN • COLLABORATE • GROW
          </p>
        </div>
      </section>
    </div>
  );
}
