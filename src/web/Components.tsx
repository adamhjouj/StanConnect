import { Asset } from 'expo-asset';
import { ArrowRight, Bookmark, MapPin, Sparkles, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { sharedInterests, type Interest, type Profile } from '../model';

const portraits: Record<string, string> = {
  maya: Asset.fromModule(require('../../assets/creators/maya.jpg')).uri,
  jules: Asset.fromModule(require('../../assets/creators/jules.jpg')).uri,
  alex: Asset.fromModule(require('../../assets/creators/alex.jpg')).uri,
  sam: Asset.fromModule(require('../../assets/creators/sam.jpg')).uri,
};

export function Portrait({ creator }: { creator: Profile }) {
  const photo = portraits[creator.id];
  return photo
    ? <img className="portrait" src={photo} alt="" />
    : <div className="portrait portrait-initials" aria-hidden="true">
        {creator.name.split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join('')}
      </div>;
}

export function Button({ icon: Icon, children, variant = 'primary', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  icon?: LucideIcon; variant?: 'primary' | 'secondary' | 'quiet';
}) {
  return (
    <button type="button" className={`button button-${variant}`} {...props}>
      {children}{Icon && <Icon size={16} aria-hidden="true" />}
    </button>
  );
}

export function Chip({ label, selected, icon: Icon, onClick }: {
  label: string; selected: boolean; icon?: LucideIcon; onClick: () => void;
}) {
  return (
    <button type="button" className="chip" aria-pressed={selected} onClick={onClick}>
      {Icon && <Icon size={15} aria-hidden="true" />}{label}
    </button>
  );
}

export function Tags({ all, shared }: { all: Interest[]; shared: Interest[] }) {
  return (
    <ul className="tags">
      {all.map((interest) => (
        <li className={shared.includes(interest) ? 'tag tag-shared' : 'tag'} key={interest}>{interest}</li>
      ))}
    </ul>
  );
}

export function Empty({ icon: Icon, title, description, children }: {
  icon: LucideIcon; title: string; description: string; children?: ReactNode;
}) {
  return (
    <section className="empty">
      <span className="icon-surface"><Icon size={23} aria-hidden="true" /></span>
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </section>
  );
}

export function SaveButton({ creator, saved, onSave }: { creator: Profile; saved: boolean; onSave: () => void }) {
  return (
    <button type="button" className="icon-button bookmark" aria-label={`${saved ? 'Unsave' : 'Save'} ${creator.name}`}
      aria-pressed={saved} onClick={onSave}>
      <Bookmark aria-hidden="true" size={18} fill={saved ? 'currentColor' : 'none'} />
    </button>
  );
}

export function CreatorCard({ creator, interests, saved, onSave, onOpen }: {
  creator: Profile; interests: Interest[]; saved: boolean; onSave: () => void; onOpen: () => void;
}) {
  const shared = sharedInterests(creator, interests);
  const tags = [...shared, ...creator.interests.filter((interest) => !shared.includes(interest))].slice(0, 3);
  return (
    <article className="creator-card">
      <div className="creator-photo">
        <Portrait creator={creator} />
        {shared.length > 0 && (
          <span className="match"><Sparkles size={14} aria-hidden="true" />{shared.length} shared {shared.length === 1 ? 'interest' : 'interests'}</span>
        )}
        <SaveButton creator={creator} saved={saved} onSave={onSave} />
      </div>
      <div className="creator-info">
        <h3>{creator.name}</h3>
        <p>{creator.role}</p>
        <Tags all={tags} shared={shared} />
        <footer className="creator-footer">
          <span><MapPin size={15} aria-hidden="true" />{creator.neighborhood || creator.city}</span>
          <button type="button" className="text-button" aria-label={`View ${creator.name}'s profile`} onClick={onOpen}>
            View profile <ArrowRight size={16} aria-hidden="true" />
          </button>
        </footer>
      </div>
    </article>
  );
}
