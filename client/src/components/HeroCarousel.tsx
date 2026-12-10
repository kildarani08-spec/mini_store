import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { imageUrl } from "../lib/format";

const SLIDE_MS = 6000;

export default function HeroCarousel() {
  const [slides, setSlides] = useState<any[]>([]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(function () {
    apiRequest("/banners/active?placement=HERO")
      .then(function (data) {
        setSlides(data.banners);
      })
      .catch(function () {
        setSlides([]);
      })
      .finally(function () {
        setLoaded(true);
      });
  }, []);

  // Auto-rotate (stops while the mouse is over the carousel)
  useEffect(function () {
    if (slides.length < 2 || paused === true) {
      return;
    }
    const timer = setInterval(function () {
      setIndex(function (old) {
        return (old + 1) % slides.length;
      });
    }, SLIDE_MS);
    return function () {
      clearInterval(timer);
    };
  }, [slides, paused]);

  function goTo(newIndex: number) {
    const count = slides.length;
    setIndex((newIndex + count) % count);          // wraps around: -1 → last
  }

  if (loaded === false) {
    return <div className="hero skeleton" />;
  }

  // No slides scheduled → simple fallback hero (the page never looks broken)
  if (slides.length === 0) {
    return (
      <section className="hero">
        <div className="hero-content">
          <h1 className="hero-title">Everyday fashion</h1>
          <Link to="/shop" className="button primary">Shop now</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="carousel"
      onMouseEnter={function () { setPaused(true); }}
      onMouseLeave={function () { setPaused(false); }}>

      {slides.map(function (slide, i) {
        let className = "hero carousel-slide";
        if (i === index) {
          className = className + " active";
        }
        return (
          <div key={slide.id} className={className}
            style={{ backgroundImage: "url(" + imageUrl(slide.image_path) + ")" }}
            aria-hidden={i !== index}>
            <div className="hero-content">
              {slide.highlight !== null && <span className="hero-eyebrow">{slide.highlight}</span>}
              {slide.title !== null && <h2 className="hero-title">{slide.title}</h2>}
              <p className="hero-text">{slide.message}</p>
              {slide.link_url !== null && slide.link_label !== null && (
                <Link to={slide.link_url} className="button primary">{slide.link_label}</Link>
              )}
            </div>
          </div>
        );
      })}

      {slides.length > 1 && (
        <>
          <button className="carousel-arrow left" aria-label="Previous slide"
            onClick={function () { goTo(index - 1); }}>‹</button>
          <button className="carousel-arrow right" aria-label="Next slide"
            onClick={function () { goTo(index + 1); }}>›</button>
          <div className="carousel-dots">
            {slides.map(function (slide, i) {
              let className = "dot";
              if (i === index) {
                className = "dot active";
              }
              return (
                <button key={slide.id} className={className} aria-label={"Go to slide " + (i + 1)}
                  onClick={function () { goTo(i); }} />
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}