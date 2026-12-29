import { Link } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';

export default function FirebaseRequired() {
  return (
    <div className="container">
      <div className="access-denied page-transition">
        <span className="icon-tile red"><LockKeyhole size={26} /></span>
        <h1>Firebase is required</h1>
        <p className="muted">
          Authentication and business records are unavailable until a valid Firebase configuration is provided.
          Configure all six <code>VITE_FIREBASE_*</code> variables, then restart or rebuild the application.
        </p>
        <Link to="/" className="btn btn-dark">Back to website</Link>
      </div>
    </div>
  );
}
