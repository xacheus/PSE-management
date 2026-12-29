import { Link } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';

export default function FirebaseRequired() {
  return (
    <div className="container">
      <div className="access-denied page-transition">
        <span className="icon-tile red"><LockKeyhole size={26} /></span>
        <h1>Service temporarily unavailable</h1>
        <p className="muted">
          Sign-in and business records are unavailable right now. Please try again in a moment. If this
          message continues, contact your PSE administrator.
        </p>
        <Link to="/" className="btn btn-dark">Back to website</Link>
      </div>
    </div>
  );
}
