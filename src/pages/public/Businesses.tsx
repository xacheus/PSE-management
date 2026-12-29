import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Search } from 'lucide-react';
import { usePSE } from '../../lib/store';
import { BusinessStatusBadge, Reveal, SafeImg } from '../../components/ui';

export default function Businesses() {
  const { db } = usePSE();
  const [sector, setSector] = useState('All');
  const [query, setQuery] = useState('');

  const businesses = useMemo(
    () => [...db.businesses].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [db.businesses],
  );
  const sectors = useMemo(() => ['All', ...Array.from(new Set(businesses.map((b) => b.sector)))], [businesses]);

  const filtered = businesses.filter((b) => {
    const matchSector = sector === 'All' || b.sector === sector;
    const q = query.trim().toLowerCase();
    const matchQuery =
      !q ||
      b.name.toLowerCase().includes(q) ||
      b.sector.toLowerCase().includes(q) ||
      b.tagline.toLowerCase().includes(q);
    return matchSector && matchQuery;
  });

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="page-hero-inner">
            <span className="eyebrow" style={{ color: '#ff7b7b' }}>Portfolio</span>
            <h1>Our businesses</h1>
            <p>
              Four growing companies, one enterprise. Each PSE business operates independently under its
              own brand — explore them below.
            </p>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="toolbar">
            <div className="filter-row mb-0">
              {sectors.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`chip ${sector === s ? 'active' : ''}`}
                  onClick={() => setSector(s)}
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="search-box">
              <Search size={18} />
              <input
                className="input"
                placeholder="Search businesses…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search businesses"
              />
            </div>
          </div>

          {filtered.length > 0 ? (
            <div className="grid grid-2 mt-8">
              {filtered.map((b, i) => (
                <Reveal key={b.id} delay={(i % 2) * 90}>
                  <article className="card biz-card" style={{ height: '100%' }}>
                    <SafeImg src={b.image} alt={`${b.name} — ${b.sector}`} className="biz-card-img" />
                    <div className="biz-card-body">
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <span className="badge badge-black">{b.sector}</span>
                        <BusinessStatusBadge status={b.status} />
                      </div>
                      <h3>{b.name}</h3>
                      <div className="tagline">{b.tagline}</div>
                      <p>{b.description}</p>
                      <div>
                        <Link to={`/businesses/${b.slug}`} className="btn btn-dark btn-sm">
                          Discover {b.name} <ArrowRight size={15} />
                        </Link>
                      </div>
                    </div>
                  </article>
                </Reveal>
              ))}
            </div>
          ) : (
            <div className="empty-state card">
              <h3>No businesses match that search</h3>
              <p>Try a different sector or search term.</p>
              <button
                type="button"
                className="btn btn-dark btn-sm"
                onClick={() => {
                  setSector('All');
                  setQuery('');
                }}
              >
                Show all businesses
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
