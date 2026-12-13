import { render } from 'preact';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { signal } from '@preact/signals';
import { signup, waitlistConfigured, type SignupOutcome } from '../../shared/waitlist-client';
import { ArrowRight, Basket, Branch, Check, Egg, SeedBag, Sprout, Sun } from './icons';
import { FACTS, PHASES, PHASE_LABEL } from './progress';
import './styles.css';

type Status =
  | { kind: 'idle' }
  | { kind: 'sending' }
  | { kind: 'done' }
  | {
      kind: 'notice';
      tone: 'error' | 'info';
      text: string;
      link?: { href: string; label: string };
    };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const AFTER_SIGNUP: Record<
  Exclude<SignupOutcome, 'ok'>,
  { tone: 'error' | 'info'; text: string; link?: { href: string; label: string } }
> = {
  duplicate: { tone: 'info', text: 'That address is already on the list.' },
  invalid: { tone: 'error', text: 'That does not look like an email address.' },
  limited: {
    tone: 'error',
    text: 'Too many sign-ups from this network in the last hour. Please try again later.',
  },
  offline: {
    tone: 'info',
    text: 'The waitlist is not connected right now. You can follow along on',
    link: { href: FACTS.repository, label: 'GitHub' },
  },
};

function WaitlistForm({ id }: { id: string }) {
  // The signals live in one memoised object, so they survive every re-render of the form.
  const form = useMemo(() => ({ email: signal(''), status: signal<Status>({ kind: 'idle' }) }), []);
  const input = useRef<HTMLInputElement>(null);
  const inputId = `${id}-email`;
  const statusId = `${id}-status`;
  const hintId = `${id}-hint`;

  const submit = async (event: Event) => {
    event.preventDefault();
    const address = form.email.value.trim();
    if (!EMAIL.test(address)) {
      form.status.value = {
        kind: 'notice',
        tone: 'error',
        text: 'Enter an address like you@example.com.',
      };
      input.current?.focus();
      return;
    }
    form.status.value = { kind: 'sending' };
    const params = new URLSearchParams(window.location.search);
    const utm: Record<string, string> = {};
    for (const key of ['source', 'medium', 'campaign']) {
      const value = params.get(`utm_${key}`);
      if (value) utm[key] = value;
    }
    const outcome = await signup({
      email: address,
      source: { referrer: document.referrer || undefined, utm, page: 'landing' },
      tag: 'waitlist',
    });
    form.status.value =
      outcome === 'ok' ? { kind: 'done' } : { kind: 'notice', ...AFTER_SIGNUP[outcome] };
  };

  const current = form.status.value;
  const locked = current.kind === 'sending' || current.kind === 'done';
  const failed = current.kind === 'notice' && current.tone === 'error';
  const message =
    current.kind === 'done'
      ? 'You’re on the list. You’ll get one email when there is something to play.'
      : current.kind === 'notice'
        ? current.text
        : '';

  return (
    <form class="waitlist" noValidate onSubmit={submit} data-waitlist={id}>
      <label class="waitlist__label" for={inputId}>
        Email address
      </label>
      <div class="waitlist__row">
        <input
          ref={input}
          id={inputId}
          class="waitlist__input"
          type="email"
          name="email"
          autocomplete="email"
          inputmode="email"
          placeholder="you@example.com"
          required
          disabled={locked}
          aria-invalid={failed}
          aria-describedby={`${statusId} ${hintId}`}
          onInput={(event) => {
            form.email.value = event.currentTarget.value;
            if (failed) form.status.value = { kind: 'idle' };
          }}
        />
        <button class="button button--primary" type="submit" disabled={locked}>
          {current.kind === 'sending' ? (
            'Saving…'
          ) : current.kind === 'done' ? (
            <>
              <Check size={18} /> On the list
            </>
          ) : (
            <>
              Save me a plot <ArrowRight size={18} />
            </>
          )}
        </button>
      </div>
      <p
        id={statusId}
        class={`waitlist__status${failed ? ' waitlist__status--error' : ''}`}
        role={failed ? 'alert' : 'status'}
        aria-live="polite"
      >
        {message}
        {current.kind === 'notice' && current.link && (
          <>
            {' '}
            <a href={current.link.href}>{current.link.label}</a>.
          </>
        )}
      </p>
      <p id={hintId} class="waitlist__hint">
        One email when there is something to play. No newsletters.
      </p>
      {!waitlistConfigured() && (
        <p class="waitlist__hint">
          <a href={FACTS.repository}>Follow along on GitHub</a> until it is.
        </p>
      )}
    </form>
  );
}

/** Fades sections in as they scroll into view. Skipped for people who ask for less motion. */
function useReveal(): void {
  useEffect(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    elements.forEach((element) => element.classList.add('reveal'));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('reveal--in');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);
}

function Wordmark() {
  return (
    <a class="wordmark" href="./">
      <Sprout size={26} />
      <span>Little Acre</span>
    </a>
  );
}

function Landing() {
  useReveal();
  return (
    <>
      <a class="skip" href="#main">
        Skip to the content
      </a>
      <header class="masthead">
        <Wordmark />
        <nav aria-label="Page">
          <a href="#milestones">Milestones</a>
          <a href="#questions">Questions</a>
          <a class="masthead__repository" href={FACTS.repository}>
            <Branch size={18} /> Repository
          </a>
        </nav>
      </header>

      <main id="main">
        <section class="hero" data-od-id="hero" data-reveal>
          <div class="hero__copy">
            <p class="eyebrow">A cozy 3D farm, built in public</p>
            <h1>
              Your little acre,
              <br />
              in your pocket.
            </h1>
            <p class="lede">
              Plant, feed, harvest and decorate a small 3D farm. Little Acre is being made in
              the open, one model and one milestone at a time, by one developer.
            </p>
            <WaitlistForm id="top" />
          </div>
          <figure class="hero__picture">
            <img
              class="hero__photo"
              src="./img/hero.png"
              width="1280"
              height="720"
              alt="The farm in Little Acre: ten tilled plots in two rows on a green meadow, with a farmhouse, a well, fruit trees, sunflowers and a wheat field around them."
            />
            <img
              class="hero__phone"
              src="./img/phone.png"
              width="540"
              height="1080"
              alt="The same farm seen on a phone held upright."
            />
          </figure>
        </section>

        <section class="facts" aria-label="What is true today" data-od-id="facts" data-reveal>
          <div class="fact">
            <SeedBag size={28} />
            <p>
              <strong>{FACTS.models} models</strong>
              <span>Every tree, animal and tool is generated in code. No model files.</span>
            </p>
          </div>
          <div class="fact">
            <Sun size={28} />
            <p>
              <strong>{FACTS.drawCalls} draw calls</strong>
              <span>For the whole farm scene, merged so a phone can afford it.</span>
            </p>
          </div>
          <div class="fact">
            <Sprout size={28} />
            <p>
              <strong>One developer</strong>
              <span>Mamoun, with every milestone and its checks written up in the open.</span>
            </p>
          </div>
        </section>

        <section id="milestones" class="ledger" data-od-id="milestones" data-reveal>
          <div class="section-head">
            <p class="eyebrow">The ledger</p>
            <h2>How far it has got</h2>
            <p class="lede">
              Nothing is called done until its checks pass and it has been played on a real
              phone. This is where each part stands.
            </p>
          </div>
          <ol class="ledger__list">
            {PHASES.map((phase) => (
              <li class={`ledger__row ledger__row--${phase.state}`} key={phase.name}>
                {phase.state === 'built' ? (
                  <Check size={20} />
                ) : (
                  <span class="ledger__dot" aria-hidden="true" />
                )}
                <span class="ledger__name">{phase.name}</span>
                <span class="ledger__detail">{phase.detail}</span>
                <span class="chip">{PHASE_LABEL[phase.state]}</span>
              </li>
            ))}
          </ol>
        </section>

        <section class="day" data-od-id="day" data-reveal>
          <div class="day__copy">
            <div class="section-head">
              <p class="eyebrow">The loop</p>
              <h2>A day on the farm</h2>
            </div>
            <ol class="day__list">
            <li>
              <Sun size={22} />
              <h3>Morning</h3>
              <p>
                Collect what ripened overnight, feed the animals and start the slow crops.
                Five minutes, twice a day, is the whole idea.
              </p>
            </li>
            <li>
              <Basket size={22} />
              <h3>Evening</h3>
              <p>
                Harvest, deliver the best orders and buy the next unlock: a coop, a pasture, a
                gazebo for the garden.
              </p>
            </li>
            <li>
              <Egg size={22} />
              <h3>Overnight</h3>
              <p>
                Nothing withers and nothing is lost. The timers keep running, so tomorrow
                morning there is a reason to come back.
              </p>
            </li>
          </ol>
          </div>
          <div class="gallery">
            <figure class="gallery__item gallery__item--wide">
              <img
                src="./img/gallery-crops.png"
                width="1280"
                height="720"
                alt="Plots with wheat, tomatoes, carrots, corn and radishes growing on them."
                loading="lazy"
              />
              <figcaption>Crops on the plots</figcaption>
            </figure>
            <figure class="gallery__item">
              <img
                src="./img/gallery-animals.png"
                width="1280"
                height="720"
                alt="A chicken coop with its run and a windmill at the edge of the farm, beside the plots."
                loading="lazy"
              />
              <figcaption>The coop and the windmill</figcaption>
            </figure>
            <figure class="gallery__item">
              <img
                src="./img/gallery-garden.png"
                width="1280"
                height="720"
                alt="A stone fountain in the evening light, with a gazebo to its left and a rose arch to its right."
                loading="lazy"
              />
              <figcaption>A fountain from the shop, in the evening light</figcaption>
            </figure>
          </div>
        </section>

        <section class="honest" data-od-id="not-yet" data-reveal>
          <p class="eyebrow">Straight answer</p>
          <h2>What it isn’t yet</h2>
          <p class="lede">
            There is no store release and no public build today. What exists is a farm you can
            play in a browser: crops, a coop, orders, a shop, levels, decorations, a day-night
            cycle and postcards. Visiting friends, trading and clubs are designed and not yet
            built.
          </p>
        </section>

        <section id="questions" class="faq" data-od-id="faq" data-reveal>
          <div class="section-head">
            <p class="eyebrow">Questions</p>
            <h2>What people ask</h2>
          </div>
          <dl class="faq__list">
            <dt>When can I play?</dt>
            <dd>
              People on the waitlist get the first playable link. There is no date yet; the
              ledger above shows what has to land first.
            </dd>
            <dt>Will it cost anything?</dt>
            <dd>
              It will be free to play. Paying will buy looks and time, never progress. Nothing
              is for sale today.
            </dd>
            <dt>Which phones?</dt>
            <dd>Android first, as an app and in the browser. iOS comes after.</dd>
            <dt>Who is making it?</dt>
            <dd>
              One developer, Mamoun, with the whole process in the open: every milestone and
              the checks behind it are written up in the{' '}
              <a href={FACTS.repository}>repository on GitHub</a>.
            </dd>
          </dl>
        </section>
      </main>

      <section class="band" data-od-id="signup-band">
        <div class="band__inner">
          <div class="band__copy">
            <p class="eyebrow">The waitlist</p>
            <h2>Save me a plot</h2>
            <p class="lede">One email when there is something to play, and nothing else.</p>
          </div>
          <WaitlistForm id="bottom" />
        </div>
      </section>

      <footer class="colophon">
        <p>
          <Wordmark />
        </p>
        <p class="colophon__meta">
          Built in public by Mamoun · <a href={FACTS.repository}>Source on GitHub</a> ·{' '}
          <a href="./stats/">Waitlist numbers</a>
        </p>
      </footer>
    </>
  );
}

const root = document.getElementById('app');
if (root) render(<Landing />, root);
