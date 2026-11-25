import Link from 'next/link';
import { SiteShell } from '@/components/site-shell';
import { Icon } from '@/components/icon';
import styles from '@/components/portal.module.css';

export default function LoginPreview() {
  return <SiteShell showFooterPreview={false}><main id="main" className={`${styles.container} ${styles.chooser}`}>
    <h1>CHOOSE YOUR VIEW.</h1>
    <div className={styles.choiceGrid}>
      <Link href="/family" className={styles.choice}><Icon name="users" size={32}/><h2>Parent view</h2><p>View your player’s sessions, drill levels, and approvals.</p><span>Open parent view <Icon/></span></Link>
      <Link href="/trainer/" className={styles.choice}><Icon name="ball" size={32}/><h2>Trainer view</h2><p>Manage players, log sessions, and review progress.</p><span>Open trainer view <Icon/></span></Link>
    </div>
  </main></SiteShell>;
}
