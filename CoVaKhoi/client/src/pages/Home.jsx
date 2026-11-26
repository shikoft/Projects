import React, { useEffect, useRef } from 'react';
import { Icon, useStore } from '../components/Common.jsx';
import { Menu } from '../components/Shop.jsx';
export default function Home() {
  const { boot } = useStore();
  const home = useRef(null);
  useEffect(() => {
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      }
    }, { threshold: 0.12 });
    const targets = home.current.querySelectorAll('.showcaseItem, .bookingband');
    targets.forEach(target => {
      target.classList.add('reveal');
      observer.observe(target);
    });
    return () => {
      observer.disconnect();
      targets.forEach(target => target.classList.remove('reveal', 'revealed'));
    };
  }, []);
  return (
    <main ref={home} className="homePage">
      <section className="hero">
        <div className="heroText">
          <span className="eyebrow">
            <i /> VIETNAMESE COFFEE HOUSE
          </span>
          <h1>
            Cỏ <em>&</em> Khói<span>.</span>
          </h1>
          <p className="tagline">A little pause in a busy day.</p>
          <p className="intro">Cà phê đậm vị, trà ủ thơm và một chỗ ngồi dành cho bạn.</p>
          <div className="actions">
            <a className="primary" href="/menu">
              Khám phá thực đơn <Icon name="arrow" size={17} />
            </a>
            <a className="secondary" href="/booking">
              Đặt bàn
            </a>
          </div>
        </div>
        <figure className="heroPhoto">
          <img src="/images/cafe.webp" alt="Cận cảnh tách cà phê espresso trên quầy gỗ" />
          <figcaption>
            <Icon name="clock" size={16} />
            {boot.config.hours}
          </figcaption>
        </figure>
      </section>
      <Menu featured />
      <section className="wrap bookingband">
        <div>
          <span className="eyebrow">HẸN TẠI QUÁN</span>
          <h2>Chọn bàn cho buổi hẹn.</h2>
          <p>Xem bàn trong nhà và sân vườn theo khung giờ bạn muốn ghé.</p>
        </div>
        <a className="lightbtn" href="/booking">
          Xem lịch bàn <Icon name="calendar" />
        </a>
      </section>
    </main>
  );
}
