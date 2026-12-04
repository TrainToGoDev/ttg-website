"use client";

import { useState } from "react";
import styles from "./player-card.module.css";

export interface PlayerCardProps {
  name: string;
  age?: number | null;
  photoSrc?: string;
  compact?: boolean;
}

function PlayerPortrait({ name, photoSrc }: Pick<PlayerCardProps, "name" | "photoSrc">) {
  const [failed, setFailed] = useState(false);
  const hasPhoto = Boolean(photoSrc && !failed);

  return (
    // Authorized portrait URLs can be temporary, so serve them without an image proxy.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={`${styles.portrait} ${hasPhoto ? styles.photo : styles.silhouette}`}
      src={hasPhoto ? photoSrc : "/brand/ttg-dribbling-silhouette.png"}
      alt={hasPhoto ? `${name}'s player portrait` : "Generic TTG basketball player silhouette"}
      width={320}
      height={440}
      onError={hasPhoto ? () => setFailed(true) : undefined}
    />
  );
}

export function PlayerCard({
  name,
  age,
  photoSrc,
  compact = false,
}: PlayerCardProps) {
  const nameParts = name.trim().split(/\s+/);
  const firstName = nameParts.length > 1 ? nameParts.shift() : undefined;
  const lastName = nameParts.join(" ");

  return (
    <article
      className={`${styles.card} ${compact ? styles.compact : ""}`}
      aria-label={`${name} player card`}
      data-testid="player-card"
      data-artwork="ttg-gold-v1"
    >
      <div className={styles.frame} aria-hidden="true" />
      <div className={styles.interior} aria-hidden="true">
        <span className={styles.courtCircle} />
        <span className={styles.courtLine} />
      </div>

      <span className={styles.logo} role="img" aria-label="Official TTG logo" />
      <p className={styles.series}>Player Series / 01</p>

      <div className={styles.portraitArea}>
        <PlayerPortrait key={photoSrc ?? "silhouette"} name={name} photoSrc={photoSrc} />
      </div>

      <div className={styles.nameplate}>
        <div className={styles.nameDetails}>
          <p className={styles.name} title={name} aria-label={name}>
            {firstName && <span className={styles.firstName}>{firstName}</span>}
            <span className={styles.lastName}>{lastName}</span>
          </p>
          {typeof age === 'number' && <p className={styles.age}>Age {age}</p>}
        </div>
      </div>
    </article>
  );
}
