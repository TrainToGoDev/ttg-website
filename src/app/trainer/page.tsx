import { HostedTrainerRoster } from '@/components/hosted-trainer-roster';
import { DemoPlayerGrid, TrainerAtAGlance } from '@/components/preview-overview';
import styles from '@/components/live-portal.module.css';

export default function TrainerPage() {
  return <HostedTrainerRoster demoRoster={<>
    <section className={styles.details} aria-labelledby="trainer-demo-players">
      <h2 id="trainer-demo-players">Demo players</h2>
      <DemoPlayerGrid trainer />
    </section>
    <TrainerAtAGlance />
  </>} />;
}
