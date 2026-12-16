import { Link } from 'react-router';
import { EmptyState } from '../ui/kit';

export function NotFound() {
  return (
    <div className="mx-auto max-w-xl pt-10">
      <EmptyState title="No page here" action={<Link to="/" className="font-medium text-chalk hover:underline">Pick a matchup</Link>}>
        The link may be from an older build. Start from the matchup screen.
      </EmptyState>
    </div>
  );
}
