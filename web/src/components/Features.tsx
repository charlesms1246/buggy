import { deployments } from '../lib/deployments'
import { short } from '../lib/chains'
import { Block, FeatureHead, FeatureList, Window } from '../ui/ui'
import { REPO } from '../ui/cls'
import { PortcullisCard, QGuardCard } from './KitLive'
import { ProbeCard } from './ProbeCard'

const failClosed = `(bool ok, bytes memory ret) =
  precompile.staticcall(encodeVerify(pubkey, signature, message));
if (!ok || ret.length < 32) revert PrecompileInactive(precompile);
uint256 word = _word(ret, 0);
if (word > 1) revert MalformedReturn(precompile);
return word == 1;`

const addr = (name: string) => {
  const a = deployments.contracts[name]
  return a ? short(a, 6, 4) : 'not deployed'
}

export function FailClosedFeature() {
  return (
    <Block id="kit" label="FailClosedPQ and CapabilityProbe">
      <FeatureHead
        first="FailClosedPQ"
        second="a missing answer is a no"
        body="A Solidity library for PQ security gates. No answer, a short answer or a failed call reverts, and a 32-byte false is a refusal. CapabilityProbe is one view call that says which precompiles really answer, so a deploy script can stop before it ships a gate that cannot close."
        href={`${REPO}/blob/main/contracts/src/FailClosedPQ.sol`}
        cta="Read FailClosedPQ.sol"
      />
      <Window title={`FailClosedPQ.sol · CapabilityProbe ${addr('CapabilityProbe')}`} className="reveal mt-12">
        <div className="grid divide-y divide-border lg:grid-cols-[1.5fr_1fr] lg:divide-x lg:divide-y-0">
          <pre className="code p-6 text-fg/85 lg:p-8">
            <code>{failClosed}</code>
          </pre>
          <ProbeCard />
        </div>
      </Window>
      <FeatureList items={['Reverts on empty success', 'Rejects short replies', 'Rejects malformed verdicts', 'Requires a proven ML-DSA-87 key', 'One probe for every precompile', 'One library for every gate']} />
    </Block>
  )
}

export function QGuardFeature() {
  return (
    <Block id="qguard" label="QGuard">
      <FeatureHead
        first="QGuard"
        second="a PQ key for the EVM lane"
        body="A smart wallet that runs a call only with an ML-DSA-87 signature over it, bound to chain, wallet, nonce and deadline. The owner's key is read on chain and must be possession-proven, so a leaked classical key moves nothing."
        href={`${REPO}/blob/main/contracts/src/QGuard.sol`}
        cta="Read QGuard.sol"
      />
      <Window title={`QGuard ${addr('QGuard')} · testnet`} className="reveal mt-12">
        <QGuardCard />
      </Window>
      <FeatureList items={['ML-DSA-87 over every call', 'Chain, wallet, nonce, deadline', 'Replay refused', 'Key read on chain', 'ERC-1271 signatures', 'Any account can relay']} />
    </Block>
  )
}

export function PortcullisFeature() {
  return (
    <Block id="portcullis" label="Portcullis">
      <FeatureHead
        first="Portcullis"
        second="allowances that expire"
        body="A Permit2-style allowance manager. Every grant has a hard cap and an expiry no more than a day out, set to match the owner's authorisation window, since a contract cannot read the window itself. One lockdown call zeroes a list of grants."
        href={`${REPO}/blob/main/contracts/src/Portcullis.sol`}
        cta="Read Portcullis.sol"
      />
      <Window title={`Portcullis ${addr('Portcullis')} · testnet`} className="reveal mt-12">
        <PortcullisCard />
      </Window>
      <FeatureList items={['Hard cap per grant', 'Expiry at most one day', 'Lockdown in one call', 'Over-cap pulls refused', 'Expired pulls refused', 'Checks token return values']} />
    </Block>
  )
}
