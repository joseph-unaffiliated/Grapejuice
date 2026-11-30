import React, { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import {
  StorefrontArticlePage,
  type StorefrontArticleBeliefSection,
} from '../../components/storefront/StorefrontArticlePage';
import { StorefrontBMitzvahStrip } from '../../components/storefront/StorefrontBMitzvahStrip';
import { useStorefrontActions } from '../../components/storefront/StorefrontChrome';
import { useHolidayRoadmapBlocks } from '../../components/storefront/useHolidayRoadmapBlocks';
import { MobilePromoCard } from '../../components/mobile/MobilePromoCard';
import {
  BMITZVAH_PILOT_INTEREST,
  BMITZVAH_STRIP_BODY,
  BMITZVAH_STRIP_HEADLINE,
  BMITZVAH_STRIP_PRIMARY_LABEL,
} from '../../constants/storefrontBMitzvahCopy';
import { storefrontPassoverStripCopy } from '../../constants/storefrontBuildBoxStripCopy';
import { PASSOVER_NOTIFY_INTEREST } from '../../constants/pilotHolidays';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import { useStorefrontHomeMode } from '../../hooks/useStorefrontHomeMode';
import { useStorefrontInterest } from '../../hooks/useStorefrontInterest';
import { OUR_STORY_COPY } from '../../constants/storefrontOurStoryCopy';
import { spacing } from '../../constants/theme';
import { usePublishRavSurface } from '../../hooks/usePublishRavSurface';
import { getHanukkahConfig, peekHanukkahConfig } from '../../services/firestore/config';
import type { MainStackParamList } from '../../navigation/types';

export function StorefrontOurStoryScreen() {
  const navigation = useNavigation<StackNavigationProp<MainStackParamList>>();
  const { startBox, goHome } = useStorefrontActions();
  usePublishRavSurface({ type: 'content', id: 'our-story', label: 'Our Story' });
  const c = OUR_STORY_COPY;
  const [lockAt, setLockAt] = useState<string | null>(() => peekHanukkahConfig()?.lockAt ?? null);
  const [startsOn, setStartsOn] = useState<string | null>(
    () => peekHanukkahConfig()?.startsOn ?? null
  );
  const shopMode = useStorefrontHomeMode(lockAt, startsOn) === 'shop';
  const roadmapBlocks = useHolidayRoadmapBlocks({ shopMode });
  const bmitzvah = useStorefrontInterest(BMITZVAH_PILOT_INTEREST);
  const passoverInterest = useStorefrontInterest(PASSOVER_NOTIFY_INTEREST);
  const bmitzvahLabel = bmitzvah.marked ? "You're interested!" : BMITZVAH_STRIP_PRIMARY_LABEL;
  const mobileLayout = useMobileLayout();
  const shopStrip = shopMode
    ? storefrontPassoverStripCopy(passoverInterest.marked)
    : null;

  useEffect(() => {
    let cancelled = false;
    void getHanukkahConfig().then((config) => {
      if (cancelled) return;
      setLockAt(config.lockAt);
      setStartsOn(config.startsOn);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const goDonate = () => {
    void Linking.openURL('mailto:hello@grapejuice.co?subject=Make%20a%20donation');
  };
  const goGiftHanukkahBox = () => {
    navigation.navigate('GiftLanding');
  };

  return (
    <StorefrontArticlePage
      eyebrow={c.eyebrow}
      title={c.title}
      lead={c.lead}
      buildBoxHeadline={shopStrip?.headline ?? 'build your hanukkah box'}
      buildBoxBody={shopStrip?.body}
      buildBoxCtaLabel={shopStrip?.ctaLabel}
      buildBoxCtaNote={shopStrip?.ctaNote}
      buildBoxBackgroundSource={shopStrip?.backgroundSource}
      buildBoxOnPress={shopMode ? passoverInterest.toggle : undefined}
      mobileKit
      blocks={[
        {
          type: 'beliefs',
          heading: c.beliefs.heading,
          sections: c.beliefs.sections as unknown as StorefrontArticleBeliefSection[],
          paper: true,
        },
        {
          type: 'prose',
          heading: c.listening.heading,
          body: c.listening.body,
          maxWidth: 480,
          headingVariant: 'title',
          paddingTop: spacing.xl,
          paddingBottom: spacing.xl,
        },
        {
          type: 'band',
          heading: c.give.heading,
          headingMobile: c.give.headingMobile,
          body: c.give.body,
          cta: { label: c.give.primaryCta, onPress: goDonate },
          secondaryCta: shopMode
            ? undefined
            : { label: c.give.secondaryCta, onPress: goGiftHanukkahBox },
          paper: true,
        },
        ...roadmapBlocks,
        {
          type: 'node',
          node: mobileLayout ? (
            <MobilePromoCard
              centered
              headline={BMITZVAH_STRIP_HEADLINE}
              body={BMITZVAH_STRIP_BODY}
              primary={{ label: bmitzvahLabel, onPress: bmitzvah.toggle }}
            />
          ) : (
            <StorefrontBMitzvahStrip
              onInterested={bmitzvah.toggle}
              primaryLabel={bmitzvah.marked ? "You're interested!" : undefined}
              style={{ marginTop: 0, marginBottom: 0 }}
            />
          ),
        },
        {
          type: 'prose',
          heading: c.team.heading,
          body: c.team.body,
          maxWidth: 480,
        },
        {
          type: 'linkList',
          heading: c.involve.heading,
          items: [
            { label: c.involve.items[0].label, detail: c.involve.items[0].detail, onPress: goHome },
            shopMode
              ? {
                  label: c.involve.shopGiveItem.label,
                  detail: c.involve.shopGiveItem.detail,
                  onPress: passoverInterest.toggle,
                }
              : {
                  label: c.involve.items[1].label,
                  detail: c.involve.items[1].detail,
                  onPress: startBox,
                },
            {
              label: c.involve.items[2].label,
              detail: c.involve.items[2].detail,
              onPress: () => {
                void Linking.openURL('https://www.instagram.com/');
              },
            },
            {
              label: c.involve.items[3].label,
              detail: c.involve.items[3].detail,
              onPress: () => {
                void Linking.openURL('mailto:hello@grapejuice.co?subject=Joining%20the%20team');
              },
            },
            {
              label: c.involve.items[4].label,
              detail: c.involve.items[4].detail,
              onPress: () => {
                void Linking.openURL('mailto:hello@grapejuice.co?subject=Press');
              },
            },
            {
              label: c.involve.items[5].label,
              detail: c.involve.items[5].detail,
              onPress: () => {
                void Linking.openURL('mailto:hello@grapejuice.co?subject=Newsletter');
              },
            },
          ],
        },
      ]}
    />
  );
}
