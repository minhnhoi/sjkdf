import React, { useEffect, useRef, useState } from 'react';
import { Row, Col } from 'react-bootstrap';
import { FiFolder, FiShield, FiClock } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';
import '../../styles/stat-glass.css';

/** Smoothly counts from 0 to `value` once, on mount / when value changes. */
const useCountUp = (value = 0, duration = 2200) => {
  const [display, setDisplay] = useState(0);
  const raf = useRef();
  useEffect(() => {
    const target = Number(value) || 0;
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 4); // easeOutQuart — slower, softer landing
      setDisplay(Math.round(target * eased));
      if (p < 1) raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [value, duration]);
  return display;
};

/** Animated line/area sparkline — draws itself, then subtly pulses. */
const LineSpark = ({ seed = 0 }) => {
  const id = `lspark-${seed}`;
  // two point sets we morph between for a "live data" feel
  const a = '2,26 14,20 26,24 38,12 50,17 62,7 74,13 88,3';
  const b = '2,24 14,22 26,18 38,15 50,10 62,14 74,6 88,9';
  const areaA = `M2,26 L14,20 L26,24 L38,12 L50,17 L62,7 L74,13 L88,3 L88,34 L2,34 Z`;
  const areaB = `M2,24 L14,22 L26,18 L38,15 L50,10 L62,14 L74,6 L88,9 L88,34 L2,34 Z`;
  return (
    <svg className="statx__spark statx__spark--line" viewBox="0 0 90 34" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".55" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path fill={`url(#${id}-fill)`} className="statx__spark-area">
        <animate attributeName="d" values={`${areaA};${areaB};${areaA}`} dur="6s" repeatCount="indefinite" />
      </path>
      <polyline
        className="statx__spark-line"
        points={a}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <animate attributeName="points" values={`${a};${b};${a}`} dur="6s" repeatCount="indefinite" />
      </polyline>
      {/* moving glow dot along the line */}
      <circle r="2.2" fill="currentColor" className="statx__spark-dot">
        <animateMotion dur="6s" repeatCount="indefinite"
          path={`M2,26 L14,20 L26,24 L38,12 L50,17 L62,7 L74,13 L88,3`} />
      </circle>
    </svg>
  );
};

/** Animated bar sparkline — bars rise, then breathe up/down like an equalizer. */
const BarSpark = () => {
  const heights = [6, 12, 8, 18, 11, 22, 15, 26];
  return (
    <svg className="statx__spark statx__spark--bars" viewBox="0 0 90 34" fill="none" aria-hidden="true">
      {heights.map((h, i) => {
        const alt = Math.max(4, Math.min(28, h + ((i % 2) ? -6 : 6)));
        return (
          <rect
            key={i}
            x={2 + i * 11}
            width="6"
            rx="2"
            fill="currentColor"
            className="statx__spark-bar"
            style={{ animationDelay: `${i * 90}ms` }}
          >
            <animate attributeName="height"
              values={`${h};${alt};${h}`}
              dur={`${1.8 + (i % 3) * 0.4}s`}
              repeatCount="indefinite"
              begin={`${i * 0.12}s`} />
            <animate attributeName="y"
              values={`${32 - h};${32 - alt};${32 - h}`}
              dur={`${1.8 + (i % 3) * 0.4}s`}
              repeatCount="indefinite"
              begin={`${i * 0.12}s`} />
          </rect>
        );
      })}
    </svg>
  );
};

const StatCard = ({ card, index }) => {
  const value = useCountUp(card.value);
  return (
    <div
      className={`statx statx--${card.tone} animate-slide-up`}
      style={{ animationDelay: `${index * 90}ms` }}
    >
      <span className="statx__sheen" aria-hidden="true" />
      <span className="statx__dots" aria-hidden="true">
        <i /><i /><i />
      </span>

      <div className="statx__icon">{card.icon}</div>

      <div className="statx__body">
        <span className="statx__label">{card.title}</span>
        <span className="statx__value">{value}</span>
      </div>

      {card.spark === 'bar' ? <BarSpark /> : <LineSpark seed={index} />}
    </div>
  );
};

const StatsCards = ({ stats }) => {
  const { t } = useLanguage();

  const cardsData = [
    {
      title: t('dashboard.totalServices'),
      value: stats?.totalServices || 0,
      icon: <FiFolder />,
      tone: 'indigo',
      spark: 'line',
    },
    {
      title: t('dashboard.totalAccounts'),
      value: stats?.totalAccounts || 0,
      icon: <FiShield />,
      tone: 'cyan',
      spark: 'line',
    },
    {
      title: t('dashboard.pendingRequests'),
      value: stats?.pendingRequests || 0,
      icon: <FiClock />,
      tone: 'teal',
      spark: 'bar',
    },
  ];

  return (
    <Row className="g-4 mb-5">
      {cardsData.map((card, i) => (
        <Col key={i} xs={12} md={4}>
          <StatCard card={card} index={i} />
        </Col>
      ))}
    </Row>
  );
};

export default StatsCards;
