#!/usr/bin/env python3
"""Simple test to check OCR server connectivity and basic recognition"""

import base64
import cv2
import numpy as np
import requests
import json

def test_ocr_simple():
    print("Testing OCR Server...\n")
    
    # Create a simple test image with text
    print("1. Creating test image...")
    img = np.ones((100, 300, 3), dtype=np.uint8) * 255  # White background
    cv2.putText(img, "Hello 123", (30, 60), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 0, 0), 2)
    cv2.imwrite("test_image.png", img)
    print("   ✓ Test image saved as test_image.png")
    
    # Encode to base64
    print("\n2. Encoding image to base64...")
    with open("test_image.png", "rb") as f:
        b64_image = base64.b64encode(f.read()).decode("utf-8")
    print(f"   ✓ Image size: {len(b64_image)} chars")
    
    # Send to OCR server
    print("\n3. Sending to OCR server (http://127.0.0.1:5555/ocr)...")
    try:
        response = requests.post(
            "http://127.0.0.1:5555/ocr",
            json={"image": b64_image},
            timeout=60
        )
        print(f"   Status: {response.status_code}")
        
        if response.status_code == 200:
            data = response.json()
            print("\n4. Response received:")
            print(f"   Text: {data.get('text', 'N/A')}")
            print(f"   Confidence: {data.get('confidence', 0):.2%}")
            print(f"   Words detected: {len(data.get('words', []))}")
            
            words = data.get('words', [])
            if words:
                print(f"\n5. Detected words:")
                for i, word in enumerate(words[:10]):
                    print(f"   [{i+1}] '{word.get('text')}' - conf: {word.get('confidence'):.2%}")
            
            if not data.get('text'):
                print("\n   ⚠️  WARNING: No text detected!")
                print("   This might indicate a problem with:")
                print("   - Min confidence thresholds are too high")
                print("   - Text filtering is too aggressive")
                print("   - Model not recognizing the test pattern")
            
            return True
        else:
            print(f"   ✗ Error: {response.status_code}")
            print(f"   Response: {response.text}")
            return False
            
    except Exception as e:
        print(f"   ✗ Exception: {e}")
        return False

if __name__ == "__main__":
    success = test_ocr_simple()
    exit(0 if success else 1)
