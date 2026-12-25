import Link from "next/link";
import { ArrowRight, Briefcase, GraduationCap, MessageSquare, ShieldCheck, Users } from "lucide-react";

const MODULES = [
  { title: "Student Network & Hostels", desc: "Find peers & seniors by branch, year, hostel & skills.", art: "/assets/01-mobile-app/06-network-hostels-390x844.svg", icon: Users, href: "/network" },
  { title: "Mentorship & Alumni", desc: "Opt-in mentors, career stories & persistent alumni continuity.", art: "/assets/01-mobile-app/07-mentorship-prabha-bhawan-390x844.svg", icon: GraduationCap, href: "/mentorship" },
  { title: "Opportunities Hub", desc: "Internships, jobs, hackathons, research & referrals.", art: "/assets/01-mobile-app/08-opportunities-jantar-mantar-390x844.svg", icon: Briefcase, href: "/opportunities" },
  { title: "Real-Time Messaging", desc: "Private WebSocket conversations & message requests.", art: "/assets/01-mobile-app/09-messages-annapurna-courtyard-390x844.svg", icon: MessageSquare, href: "/messages" },
  { title: "Trust & Verification", desc: "Verified Student/Alumni badges, block, report & audit logs.", art: "/assets/01-mobile-app/12-trust-admin-amer-fort-390x844.svg", icon: ShieldCheck, href: "/admin-panel" },
];

export default function LandingPage() {
  return (
    <div>
      <header className="topbar">
        <Link href="/" className="brand-link">
          <span className="brand-icon">A</span>
          <span>AlmaLink MNIT</span>
        </Link>
        <div className="topbar-actions">
          <Link href="/login" className="btn btn-sm">Sign In</Link>
          <Link href="/register" className="btn btn-primary btn-sm">Join Network</Link>
        </div>
      </header>

      <section className="landing-hero">
        <img
          src="/assets/02-responsive-web/01-web-landing-hero-1440x900.svg"
          alt="AlmaLink MNIT Jaipur panorama featuring Hawa Mahal, Hostels, Prabha Bhawan, Main Gate, VLTC, and Sports Grounds"
          className="panorama"
        />
        <div className="inner">
          <span className="pill">Independent Student-Built Network · Jaipur, Rajasthan</span>
          <h1>One Campus. All Generations. One Network.</h1>
          <p className="lead">
            <strong>AlmaLink MNIT</strong> connects current students, postgraduate scholars, and verified alumni of MNIT Jaipur — from Hostels &amp; VLTC to global careers.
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

      <section style={{ maxWidth: 1200, margin: "0 auto", padding: "40px 20px" }}>
        <div className="row-between" style={{ marginBottom: 18 }}>
          <div>
            <span className="pill">Product Blueprint v1.0</span>
            <h2 style={{ margin: "6px 0 0" }}>Built Across Every Campus Landmark</h2>
          </div>
          <Link href="/groups" className="btn btn-sm">Browse Modules →</Link>
        </div>
        <div className="grid-3">
          {MODULES.map(({ title, desc, art, icon: Icon, href }) => (
            <Link key={title} href={href} className="card" style={{ padding: 0 }}>
              <div style={{ height: 118, overflow: "hidden", background: "var(--bg-soft)" }}>
                <img src={art} alt={title} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "bottom" }} />
              </div>
              <div style={{ padding: 16 }}>
                <div className="row" style={{ marginBottom: 6 }}>
                  <Icon size={17} color="var(--primary)" />
                  <strong style={{ fontSize: 15 }}>{title}</strong>
                </div>
                <p className="muted" style={{ margin: 0 }}>{desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      <footer style={{ borderTop: "1px solid var(--border)", padding: "24px 20px", textAlign: "center", background: "var(--bg-elev)" }}>
        <img
          src="/assets/02-responsive-web/04-web-section-banner-1440x240.svg"
          alt="Amer Fort and Aravalli ramparts"
          style={{ width: "100%", maxWidth: 1100, borderRadius: 12, marginBottom: 14 }}
        />
        <div className="muted">
          <strong>AlmaLink MNIT</strong> · Independent student-built product concept. Not officially affiliated with or endorsed by MNIT Jaipur without written authorization.
        </div>
      </footer>
    </div>
  );
}
