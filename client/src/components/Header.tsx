import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { apiRequest } from "../lib/api";
import HeaderActions from "./HeaderActions";
import SearchBox from "./SearchBox";
import ChatWidget from "./ChatWidget";
// 37,215,000 ms → "10:20:15"
function formatCountdown(ms: number) {
  if (ms <= 0) {
    return "00:00:00";
  }
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return String(hours).padStart(2, "0") + ":" + String(minutes).padStart(2, "0") + ":" + String(seconds).padStart(2, "0");
}

export default function Header() {
  const [banners, setBanners] = useState<any[]>([]);
  const [index, setIndex] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [menuLinks, setMenuLinks] = useState<any[]>([]);

  // 1. Scheduled banners from the DB (admin-controlled marketing content)
  useEffect(function () {
    apiRequest("/banners/active")
      .then(function (data) {
        setBanners(data.banners);
      })
      .catch(function () {
        setBanners([]);                       // no banner is fine
      });
  }, []);

  // 2. Menu links from the DB (only live collections the admin put in the menu)
  useEffect(function () {
    apiRequest("/collections/menu")
      .then(function (data) {
        setMenuLinks(data.links);
      })
      .catch(function () {
        setMenuLinks([]);                     // menu still has Home / All products
      });
  }, []);

  // 3. Rotate banners every 5 seconds
  useEffect(function () {
    if (banners.length < 2) {
      return;
    }
    const timer = setInterval(function () {
      setIndex(function (old) {
        return (old + 1) % banners.length;
      });
    }, 5000);
    return function () {
      clearInterval(timer);
    };
  }, [banners]);

  // 4. The banner shown right now
  let current = null;
  if (banners.length > 0) {
    current = banners[index];
  }

  // 5. Does it need a live countdown?
  let needsClock = false;
  if (current !== null && current.show_countdown === true && current.ends_at !== null) {
    needsClock = true;
  }

  // 6. Tick every second, only while a countdown banner is showing
  useEffect(function () {
    if (needsClock === false) {
      return;
    }
    const timer = setInterval(function () {
      setNow(Date.now());
    }, 1000);
    return function () {
      clearInterval(timer);
    };
  }, [needsClock]);

  return (
    <>
      {/* Announcement strip (scrolls away) */}
      {current !== null && (
        <div className="announcement">
          {current.highlight !== null && <em className="announcement-highlight">{current.highlight}</em>}
          {current.message}
          {needsClock && (
            <span className="announcement-timer">
              Ends in {formatCountdown(new Date(current.ends_at).getTime() - now)}
            </span>
          )}
          {current.link_url !== null && current.link_label !== null && (
            <Link to={current.link_url} className="announcement-link">{current.link_label}</Link>
          )}
        </div>
      )}

      {/* Header + category bar (stay at the top while scrolling) */}
      <div className="sticky-top">
        <header className="site-header">
          <div className="container header-inner">
            <Link to="/" className="logo">
              <span className="logo-name">MINI STORE</span>
              <span className="logo-tagline">Everyday fashion, clear prices, fast checkout.</span>
            </Link>
            <SearchBox />
            {/* Track · Account menu · Bag (icons) */}
            <HeaderActions />
          </div>
        </header>

        <nav className="category-bar">
          <div className="container category-links">
            <NavLink to="/" end>Home</NavLink>
            <NavLink to="/shop">All products</NavLink>
            {menuLinks.map(function (link: any) {
              return (
                <NavLink key={link.slug} to={"/collections/" + link.slug}>{link.title}</NavLink>
              );
            })}
            <Link to="/shop?sort=price_asc">Best prices</Link>
          </div>
        </nav>
      </div>
       <ChatWidget />
    </>
  );
}