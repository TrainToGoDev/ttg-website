import Link from 'next/link';
import styles from './site-shell.module.css';

export function TTGLogo() {
  return <span className={styles.logo} role="img" aria-label="Official TTG logo" />;
}

export function SiteShell({ children, portal = false, showFooterPreview = false, hideFooterDivider = false, portalLabel = 'Player portal', signOutHref }: {
  children: React.ReactNode;
  portal?: boolean;
  showFooterPreview?: boolean;
  hideFooterDivider?: boolean;
  portalLabel?: string;
  signOutHref?: string;
}) {
  return <>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className={styles.header}><div className={styles.headerInner}>
      <Link href="/" aria-label="TTG home"><TTGLogo /></Link>
      <nav aria-label="Main navigation" className={styles.nav}>
        <Link className={styles.portalLink} href="/preview">{portalLabel} <span aria-hidden="true">↗</span></Link>
        {!signOutHref && <Link className={styles.portalLink} href="/login/">Sign in</Link>}
        {signOutHref && <a className={styles.signOut} href={signOutHref} target="_top">Sign out</a>}
      </nav>
    </div></header>
    {portal && <div className={styles.previewBanner}>PREVIEW ONLY <span>Demo profiles and results are fictional.</span></div>}
    {children}
    <footer className={hideFooterDivider ? `${styles.footer} ${styles.noFooterDivider}` : styles.footer}><p>PUT IN THE WORK. TAKE YOUR GAME.</p>{showFooterPreview && <span>Demo preview · Fictional data · No live scoring</span>}</footer>
  </>;
}
