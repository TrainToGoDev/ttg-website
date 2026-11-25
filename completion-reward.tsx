import { Icon } from './icon';
import styles from './portal.module.css';

export function CompletionReward({ earned = false }: { earned?: boolean }) {
  return <section className={styles.completionReward} aria-label="Full program completion reward"><div><span className={styles.eyebrow}>FULL PROGRAM / THE FINISH LINE</span><h3>Elite shirt + physical trading card</h3><p>Complete every required challenge through Elite in Ball Handling, Shooting, and Finishing. Earn your TTG Elite shirt and one physical player trading card.</p><span className={styles.rewardStatus}>{earned ? 'Earned · Fictional demo' : 'Locked · Complete all Elite challenges'}</span></div><div className={styles.physicalCard} aria-hidden="true"><span className={styles.physicalLogo}/><Icon name="ball" size={38}/><strong>YOUR GAME.<br/>YOUR CARD.</strong><small>PHYSICAL TRADING CARD</small></div></section>;
}
