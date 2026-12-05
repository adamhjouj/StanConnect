/*
 * Adapted from Split Login (Login 03) by Mohammad Shehadeh.
 * https://21st.dev/@mohammadshehadeh/components/login-03
 * https://hirael.com/r/login-03.json
 *
 * MIT License
 *
 * Copyright (c) 2026 Mohammad Shehadeh
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import { Asset } from 'expo-asset';
import { AlertCircle, ArrowRight, AtSign, Coffee, LoaderCircle, MapPin } from 'lucide-react';
import { useId } from 'react';
import { Link } from './Kit';
import './instagram-welcome.css';

// A static require lets Metro bundle the image for the Expo DOM view.
const cafeImage = Asset.fromModule(require('./assets/coffee-for-two.jpg')).uri;

type InstagramWelcomeProps = {
  onContinue: () => void;
  busy: boolean;
  error: string;
  memberDestination?: string;
};

export function InstagramWelcome({ onContinue, busy, error, memberDestination }: InstagramWelcomeProps) {
  const titleId = useId();
  const accountNoteId = useId();

  return (
    <section className="instagram-welcome" aria-labelledby={titleId}>
      <header className="instagram-welcome__masthead">
        <div className="instagram-welcome__brand">
          <span className="instagram-welcome__brand-mark"><Coffee size={20} aria-hidden /></span>
          <span>Stan <strong>Connect</strong></span>
        </div>
        <p className="instagram-welcome__location"><MapPin size={15} aria-hidden /> Toronto, ON</p>
      </header>

      <div className="instagram-welcome__photo">
        <img src={cafeImage} alt="" fetchPriority="high" width={1120} height={1400} />
      </div>

      <div className="instagram-welcome__panel">
        <div className="instagram-welcome__intro">
          <h1 id={titleId} className="instagram-welcome__title">Make something <em>over coffee.</em></h1>
          <p className="instagram-welcome__lede">
            Meet fellow U of T and Toronto creators in person to trade ideas and find your next collaborator.
          </p>
        </div>

        <div className="instagram-welcome__actions">
          <button
            type="button"
            className="instagram-welcome__continue"
            aria-describedby={accountNoteId}
            aria-disabled={busy}
            onClick={() => { if (!busy) onContinue(); }}
          >
            {busy ? <LoaderCircle className="instagram-welcome__spinner" size={20} aria-hidden /> :
              <span className="instagram-welcome__provider-mark" aria-hidden />}
            <span>{busy ? 'Opening Instagram…' : 'Continue with Instagram'}</span>
            <ArrowRight size={19} aria-hidden className="instagram-welcome__arrow" />
          </button>
          <span role="status" className="instagram-welcome__visually-hidden">{busy ? 'Opening Instagram' : ''}</span>
          <p role="alert" className="instagram-welcome__error">
            {error && <><AlertCircle size={17} aria-hidden />{error}</>}
          </p>
          <div className="instagram-welcome__account-note">
            <AtSign size={17} aria-hidden />
            <p id={accountNoteId}>Use an Instagram <strong>Creator or Business</strong> account. Continuing lets us share your handle with Stanley.</p>
          </div>
          <p className="instagram-welcome__member-access">
            {memberDestination ? (
              <Link to={memberDestination} className="instagram-welcome__member">
                Open my account <ArrowRight size={16} aria-hidden />
              </Link>
            ) : (
              <>
                Existing member?{' '}
                <Link to="/sign-in" className="instagram-welcome__member">Sign in by email</Link>
              </>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}
