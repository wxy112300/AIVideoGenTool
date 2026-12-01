import type { VideoLoraSelection } from "../../../types.js";

export interface H3LoraPromptProfile {
  id: string;
  triggerWord?: string;
  instruction: string;
  usage: string;
}

/**
 * Prompt-side guidance for optional H3 adapters. This is deliberately separate
 * from workflow metadata: it helps the prompt model express the selected
 * adapter's useful visual intent without asking it to construct ComfyUI nodes.
 */
export const h3LoraPromptLibrary: Readonly<Record<string, H3LoraPromptProfile>> = {
  "minimax-h3-faceswap-ref2va-v1": {
    id: "minimax-h3-faceswap-ref2va-v1",
    triggerWord: "Faceswap",
    instruction: "For the requested face replacement, take identity from the tightly cropped reference face in <Picture 1> and the source performance from <Video 1>. Identify the source person using the user's labels and visible traits; retain the requested source pose, gaze, expression, action timing, framing, lighting, clothing, background and soundscape. Do not turn face replacement into a full character or clothing replacement, invent facial attributes, or add new shots.",
    usage: "This is a Ref2VA video face-swap adapter requiring a reference image and one source video. The app injects Faceswap separately. Keep input roles distinct and follow the user's explicit scope; do not promise exact identity, pixel preservation, original audio or lip-sync accuracy."
  },
  "minimax-h3-equi360": {
    id: "minimax-h3-equi360",
    triggerWord: "equirect360",
    instruction: "When the user requests a 360-degree or immersive environment, describe a full equirectangular spherical projection with the horizon near the vertical middle and a complete environment wrapping around the viewer. Preserve the user's subject, action, camera intent, and soundscape; do not invent a headset or stereoscopic view.",
    usage: "This adapter is for mono 360° equirectangular T2VA output. Keep the layout sentence concise and place it after the trigger; prefer static-camera or locked-tripod wording when it fits the user's request. Do not claim stereo, VR180, reference-image control, or 8-step Turbo support."
  },
  "minimax-h3-vr180-sbs": {
    id: "minimax-h3-vr180-sbs",
    triggerWord: "vr180sbs",
    instruction: "When the user requests VR180 stereo, describe one 180-degree scene as a side-by-side layout: the left half is the left-eye view and the right half is the right-eye view of the same scene, nearly identical with a slight horizontal offset. Preserve the user's subject, action, camera, timing, audio, and reference constraints; never turn it into top-bottom stereo, a mono 360-degree equirectangular panorama, or unsupported headset metadata prose.",
    usage: "Use the fixed layout sentence after the trigger and keep the adapter at strength 1.0 with native H3 21:9, 768p output. The app injects vr180sbs separately; do not repeat it as scene prose. Do not claim I2V, 8-step Turbo, or automatic 2:1 spherical packaging; those remain outside the validated path."
  },
  "minimax-h3-camera-motion-v1": {
    id: "minimax-h3-camera-motion-v1",
    triggerWord: "camera motion",
    instruction: "When the user asks for a cinematic camera move, clarify one coherent optical camera path and preserve the requested subject, action, framing, timing, and reference identity. When it fits the shot, retain natural optical depth of field, lens falloff, and restrained handheld micro-shake; do not force camera movement, shallow focus, or shake onto a static shot.",
    usage: "This is a camera/motion adapter, not a subject or action adapter. Keep explicit push-in, pull-out, orbit, tracking, aerial, static-camera, timing, and framing constraints authoritative. When combined with Realism People, keep the camera path restrained and avoid contradictory moves."
  },
  "minimax-h3-360-orbit": {
    id: "minimax-h3-360-orbit",
    instruction: "When the user asks for a frozen-time 360-degree orbit, describe one continuous camera orbit around an unchanged subject or scene: only the camera moves, every person and object stays in the same world position, and the shot returns to the starting view. Preserve the user's subject, action, framing, timing, audio, and reference identity; do not invent subject motion, cuts, zooms, morphing, or added objects.",
    usage: "Use the model-card orbit wording when it fits and provide the same image as both FL2VA endpoints. Keep the model-card baseline of 768×768, 73 frames, 28 steps, strength 1.0, and no CFG or negative prompt. This is a camera-orbit adapter, not a generic equirectangular 360 or VR180 stereo layout."
  },
  "minimax-h3-cinematic-realism": {
    id: "minimax-h3-cinematic-realism",
    instruction: "Where the brief calls for a cinematic look, describe natural highlight rolloff, tonal separation, and depth of field suited to the shot. Keep requested long takes continuous and preserve the original lighting direction, motion and soundscape.",
    usage: "V2 has no trigger word. Preserve the existing subject, framing and shot plan. Add grain, flare or a new palette only if requested."
  },
  "minimax-h3-mmh3-realism-slider-v1": {
    id: "minimax-h3-mmh3-realism-slider-v1",
    instruction: "For visible skin, preserve natural pores, freckles, wrinkles and restrained highlights where supported by the brief or reference.",
    usage: "Keep the original subject, age, framing and makeup. Apply skin guidance only where people are visible."
  },
  "minimax-h3-mmh3-realism-slider-v2": {
    id: "minimax-h3-mmh3-realism-slider-v2",
    instruction: "For visible skin, favor matte skin texture and natural highlight rolloff while preserving reference identity, fine facial features, makeup and light direction.",
    usage: "Keep the image's composition and any intentional wetness or shine. Avoid adding skin conditions, ageing, gritty texture or a closer shot."
  },
  "minimax-h3-natural-face-speech-v2": {
    id: "minimax-h3-natural-face-speech-v2",
    instruction: "For requested dialogue, preserve the exact wording, language and speaker. Describe natural lip, jaw and cheek motion in time with the spoken line.",
    usage: "Use short speech beats and natural pauses when they fit the brief. Keep silent scenes silent and keep non-dialogue audio separate."
  },
  "minimax-h3-detail-slider-v1": {
    id: "minimax-h3-detail-slider-v1",
    instruction: "With positive strength, specify visible material texture and small details already supported by the shot. With negative strength, keep fine texture subdued while retaining the subject's shape and key details.",
    usage: "Keep objects, composition, camera and focus as requested. Do not add props or surface damage solely to show more detail."
  },
  "minimax-h3-mystic-xxx-v5-fl2va": {
    id: "minimax-h3-mystic-xxx-v5-fl2va",
    instruction: "For adult content requested in the brief, preserve the described activity, body positions, continuous motion and audio timing. Keep each subject's identity and body boundaries distinct.",
    usage: "The FL2VA variant follows the brief and any first or last frame. Preserve silent scenes and avoid adding intimate activity absent from the brief."
  },
  "minimax-h3-mystic-xxx-v5-ref2va": {
    id: "minimax-h3-mystic-xxx-v5-ref2va",
    instruction: "For adult content requested in the brief, keep each reference identity bound to its own Picture or Video role while preserving the requested action and timing.",
    usage: "Use the exact reference labels and preserve their roles. Follow the brief's audio requirements and avoid adding intimate activity absent from the brief."
  },
  "minimax-h3-better-human-motion": {
    id: "minimax-h3-better-human-motion",
    instruction: "For human-centered shots, favor natural, continuous body mechanics with believable weight transfer, joint timing, balance, and restrained hand motion. Preserve the user's requested action, identity, framing, timing, camera path, and audio; do not invent extra gestures or movement.",
    usage: "This is a human-motion adapter, not a camera-motion or style adapter. Keep the action simple enough to remain coherent, and avoid exaggerated speed, acrobatics, or impossible body articulation unless explicitly requested."
  },
  "minimax-h3-facial-realism-closeup": {
    id: "minimax-h3-facial-realism-closeup",
    triggerWord: "Facial Realism",
    instruction: "When the request calls for a human face, favor believable close-up facial performance: natural skin texture, eyes, blinks, small gaze shifts, subtle expression changes, and restrained facial micro-motion. Protect the referenced person's identity and do not beautify, age, reshape, or invent facial details.",
    usage: "This is a quality/content adapter, not an acceleration or camera-motion adapter. Do not force a close-up when the user requests another framing; keep all requested action, camera, audio, and reference roles intact."
  },
  "minimax-h3-realism-people": {
    id: "minimax-h3-realism-people",
    triggerWord: "r34l1sm",
    instruction: "For human-centered shots, favor natural skin texture, visible pores, believable translucency, restrained highlights, and lifelike facial expression and hand motion; reduce oily shine and plastic or CG-looking skin without making skin gritty or changing identity. Do not turn a non-human or non-people request into a portrait.",
    usage: "This is a broad people-realism adapter. Keep any close-up emphasis subordinate to the user's requested framing, and do not invent camera motion or content that the user did not request. When combined with Camera Motion, keep optical and handheld cues subtle and let the user's explicit camera direction win."
  },
  "minimax-h3-after-midnight-ref2va-nsfw": {
    id: "minimax-h3-after-midnight-ref2va-nsfw",
    instruction: "This adult Ref2VA content adapter responds best to direct, literal physical mechanics rather than abstract euphemisms: state exact adult body placement, separated limb/hand contact points, soft-tissue compression, steady rhythmic motion, and close-mic breath/friction audio. Keep ONE focused continuous intimate action with a calm stabilized camera (locked-off or slow subtle push-in) and trim irrelevant background clutter so the prompt works with—not against—the adapter weights.",
    usage: "Ref2VA content adapter only (no extra trigger word needed). Preserve exact reference labels, adult anatomy separation, and user-requested explicitness without self-softening into vague romance prose."
  },
  "minimax-h3-hmnsfw-extreme-realism-v3": {
    id: "minimax-h3-hmnsfw-extreme-realism-v3",
    instruction: "This adult realism adapter responds best to direct, concrete physical and anatomical motion with unretouched skin topography, viscoelastic tissue yielding under contact, warm subsurface scattering, rhythmic breathing/weight transfer, and synchronized close-range foley. Favor ONE uncluttered continuous action and restrained camera movement instead of competing subplots or frantic camera choreography that fight the adapter.",
    usage: "FL2VA/Ref2VA adult realism adapter (no trigger word). Preserve the user's explicit physical intent literally without euphemistic softening, while keeping separate body boundaries and clean hands."
  },
  "minimax-h3-vbvr-pro-v2": {
    id: "minimax-h3-vbvr-pro-v2",
    instruction: "Use clear, physically grounded spatial relations, explicit contact points, and continuous cause-and-effect motion so the visual reasoning adapter can prevent object duplication, limb clipping, and teleporting. Keep each subject's relative scale, contact shadow, and world position consistent across the clip.",
    usage: "No trigger word. For neutral proportions, omit unsolicited descriptors such as sexy, busty, or curvy because V2 exaggerates them."
  },
  "minimax-h3-speed-slider-v1": {
    id: "minimax-h3-speed-slider-v1",
    instruction: "With positive strength, describe brisk, decisive physical momentum matching the requested tempo; with negative strength, emphasize slow, deliberate, smooth motion and gentle weight transfer without inventing extra cuts.",
    usage: "No trigger word. Supports negative-to-positive strength (-8 to +8). Preserve the user's requested action and timeline progression without forcing hyper-speed or frozen stillness unless requested."
  },
  "minimax-h3-mpov-v1": {
    id: "minimax-h3-mpov-v1",
    triggerWord: "mpov, first-person perspective pov video",
    instruction: "Frame the shot from the requested first-person camera perspective, keeping foreground edges, viewer-relative gaze, and organic handheld head motion coherent with the scene. Preserve the user's subject, scale relationship, lighting, and audio.",
    usage: "The app injects the canonical POV trigger prefix separately. Choose high angle, eye level, or low angle, and end the prompt by specifying which parts of the viewpoint character are visible if relevant."
  },
  "minimax-h3-kissing-together-v1": {
    id: "minimax-h3-kissing-together-v1",
    triggerWord: "kiss_tg",
    instruction: "For requested kissing, describe clean opposing head tilt for nose clearance, distinct jawlines and separated hands, gentle lip contact with restrained micro-motion, natural eyelid closing, and close-mic breath audio. Keep the camera calm and stabilized.",
    usage: "The app injects kiss_tg separately; do not repeat it as scene prose. Preserve each subject's identity and framing, and do not invent kissing absent from the brief."
  },
  "minimax-h3-unlocked-v3": {
    id: "minimax-h3-unlocked-v3",
    instruction: "For adult motion requested in the brief, use direct, literal physical mechanics—exact body placement, separated limb and hand contact points, steady rhythmic motion, and synchronized close-range breath or friction audio—rather than vague euphemisms. Keep one continuous focused action with a restrained camera.",
    usage: "FL2VA/Ref2VA adult motion adapter (no trigger word). Preserve explicit user intent and exact reference labels without adding unrequested intimate acts or distracting camera cuts."
  },
  "minimax-h3-hmnsfw-aio-v25": {
    id: "minimax-h3-hmnsfw-aio-v25",
    triggerWord: "hmmotion",
    instruction: "For adult scenes requested in the brief, describe concrete anatomical placement, clear body boundaries, viscoelastic soft-tissue yielding, steady rhythmic motion, and matching close-mic audio with one calm, uncluttered camera path.",
    usage: "The app injects hmmotion separately. Use continuous, specific prose to describe the requested action and preserve exact reference roles."
  },
  "minimax-h3-hmbreasts-v2": {
    id: "minimax-h3-hmbreasts-v2",
    instruction: "Where the brief includes bare or fitted upper-body movement, describe realistic soft-tissue weight, subtle gravity shift, inertia, and yielding contact deformation aligned with breathing and posture, while keeping proportions and natural skin texture consistent.",
    usage: "For relevant adult prompts, use the word tits inside the natural description when it matches the brief. Keep the user's requested framing, clothing, and proportions."
  }
};

export function h3LoraPromptProfileFor(id: string): H3LoraPromptProfile | undefined {
  return h3LoraPromptLibrary[id];
}

function selectionLabel(lora: VideoLoraSelection): string {
  const name = lora.name.trim() || lora.id;
  const id = lora.id.trim() || "unknown";
  const strength = Number.isFinite(lora.strength) ? `, strength ${lora.strength}` : "";
  return `${name} [${id}, purpose ${lora.purpose}${strength}]`;
}

/**
 * Return a hidden execution-context block for the H3 prompt enhancers.
 * Empty selection intentionally produces no extra prompt instructions.
 */
export function h3LoraPromptInstruction(
  loras: readonly VideoLoraSelection[] | undefined
): string {
  const selected = (loras ?? [])
    .filter((lora) => lora.id.trim())
    .filter((lora, index, values) => values.findIndex((candidate) => candidate.id === lora.id) === index);
  if (!selected.length) return "";

  return [
    "Selected H3 LoRA context (execution metadata, not user-authored content):",
    "The user has enabled the following optional LoRA adapters. Tailor the generated H3 prompt only where an adapter supports the user's intent. Preserve explicit content, reference identity, framing, camera, timing, dialogue, audio, and mode constraints. Do not mention this metadata, explain the adapter, or emit workflow commentary in the final prompt. The application injects execution trigger words separately, so do not repeat trigger words as scene prose.",
    ...selected.map((lora) => {
      const profile = h3LoraPromptProfileFor(lora.id);
      const trigger = profile?.triggerWord || lora.promptPrefixes?.filter(Boolean).join(", ") || "";
      const metadata = `- Adapter: ${selectionLabel(lora)}${trigger ? `; canonical trigger: ${trigger}` : ""}`;
      if (!profile) {
        return `${metadata}\n  Guidance: Treat this as an optional adapter; preserve user intent and do not invent unsupported effects.`;
      }
      return [
        metadata,
        `  Guidance: ${profile.instruction}`,
        `  Usage: ${profile.usage}`
      ].join("\n");
    })
  ].join("\n\n");
}
